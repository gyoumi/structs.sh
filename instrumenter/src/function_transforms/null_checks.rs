use std::collections::{HashMap, HashSet};

use walrus::ir::{self, BinaryOp, Instr, InstrLocId, StoreKind, Value};
use walrus::{
    ConstExpr, FunctionBuilder, FunctionId, GlobalKind, InstrSeqBuilder, LocalFunction, LocalId,
    Module, ModuleLocals, ValType,
};

use super::{const_i32, sequences};
use crate::Imports;

/// Lower addresses than this are a NULL dereference: wasm-ld puts a C
/// program's data at 1024 and above.
const LOWEST_VALID_ADDRESS: i32 = 1024;

/// The helpers called before each access: `null(address, offset)` only checks
/// for NULL, and the others report the access once it has passed: `read(address, offset)` for loads
/// and a copy's source, `written(address, offset, size)` for stores, fills and
/// a copy's destination. Each returns `address`.
#[derive(Clone, Copy)]
struct AddressChecks {
    null: FunctionId,
    read: FunctionId,
    written: FunctionId,
}

/// Checks every access in `functions` for NULL. Once it has passed its check,
/// each write is reported to `structs.written`, unless it's to the stack, and
/// in `reporting_reads`, each read to `structs.read`.
pub(crate) fn add_null_checks_and_access_reports(
    module: &mut Module,
    functions: &[FunctionId],
    reporting_reads: &HashSet<FunctionId>,
    imports: &Imports,
) {
    let check = add_read_helper(module, imports.null, None);
    let check_and_report = add_read_helper(module, imports.null, Some(imports.read));
    let written = add_write_helper(module, imports);
    for &id in functions {
        let checks = AddressChecks {
            null: check,
            read: if reporting_reads.contains(&id) {
                check_and_report
            } else {
                check
            },
            written,
        };
        let function = module.funcs.get_mut(id).kind.unwrap_local_mut();
        add_checks_to_function(function, &mut module.locals, checks);
    }
}

/// Calls `null` when `address + offset` is below `LOWEST_VALID_ADDRESS`. The
/// offset is the instruction's own: clang reads a global as address 0 plus its
/// offset.
fn add_null_check(body: &mut InstrSeqBuilder, address: LocalId, offset: LocalId, null: FunctionId) {
    body.local_get(address)
        .local_get(offset)
        .binop(BinaryOp::I32Add)
        .i32_const(LOWEST_VALID_ADDRESS)
        .binop(BinaryOp::I32LtU)
        .if_else(
            None,
            |then| {
                then.call(null);
            },
            |_| {},
        );
}

fn add_read_helper(module: &mut Module, null: FunctionId, read: Option<FunctionId>) -> FunctionId {
    let address = module.locals.add(ValType::I32);
    let offset = module.locals.add(ValType::I32);
    let mut helper = FunctionBuilder::new(
        &mut module.types,
        &[ValType::I32, ValType::I32],
        &[ValType::I32],
    );
    let mut body = helper.func_body();
    add_null_check(&mut body, address, offset, null);
    if let Some(read) = read {
        body.local_get(address)
            .local_get(offset)
            .binop(BinaryOp::I32Add)
            .call(read);
    }
    body.local_get(address);
    helper.finish(vec![address, offset], &mut module.funcs)
}

fn add_write_helper(module: &mut Module, imports: &Imports) -> FunctionId {
    let stack_end = stack_end(module);
    let address = module.locals.add(ValType::I32);
    let offset = module.locals.add(ValType::I32);
    let size = module.locals.add(ValType::I32);
    let mut helper = FunctionBuilder::new(
        &mut module.types,
        &[ValType::I32, ValType::I32, ValType::I32],
        &[ValType::I32],
    );
    let mut body = helper.func_body();
    add_null_check(&mut body, address, offset, imports.null);
    body.local_get(address)
        .local_get(offset)
        .binop(BinaryOp::I32Add)
        .i32_const(stack_end)
        .binop(BinaryOp::I32GeU)
        .if_else(
            None,
            |then| {
                then.local_get(address)
                    .local_get(offset)
                    .binop(BinaryOp::I32Add)
                    .local_get(size)
                    .call(imports.written);
            },
            |_| {},
        );
    body.local_get(address);
    helper.finish(vec![address, offset, size], &mut module.funcs)
}

/// The address the stack grows down from, below which nothing is on the heap,
/// or `LOWEST_VALID_ADDRESS` when the module doesn't say.
fn stack_end(module: &Module) -> i32 {
    module
        .globals
        .iter()
        .find(|global| global.name.as_deref() == Some("__stack_pointer"))
        .and_then(|global| match &global.kind {
            GlobalKind::Local(ConstExpr::Value(Value::I32(start))) => Some(*start),
            _ => None,
        })
        .unwrap_or(LOWEST_VALID_ADDRESS)
}

struct ScratchLocals<'a> {
    locals: &'a mut ModuleLocals,
    made: HashMap<(ValType, u8), LocalId>,
}

impl ScratchLocals<'_> {
    fn get(&mut self, ty: ValType, which: u8) -> LocalId {
        *self
            .made
            .entry((ty, which))
            .or_insert_with(|| self.locals.add(ty))
    }
}

/// Adds the checks to what clang compiled, and not to what the instrumenter
/// added. The address is under the stored value, so a store sets the value
/// aside first.
fn add_checks_to_function(
    function: &mut LocalFunction,
    locals: &mut ModuleLocals,
    checks: AddressChecks,
) {
    let mut spares = ScratchLocals {
        locals,
        made: HashMap::new(),
    };
    for seq in sequences(function) {
        let instrs = std::mem::take(&mut function.block_mut(seq).instrs);
        let mut rewritten = Vec::with_capacity(instrs.len());
        for (instr, loc) in instrs {
            let is_compiled = !loc.is_default();
            let before = if is_compiled {
                checks_before(&instr, &mut spares, checks)
            } else {
                Vec::new()
            };
            rewritten.extend(
                before
                    .into_iter()
                    .map(|instr| (instr, InstrLocId::default())),
            );
            rewritten.push((instr, loc));
        }
        function.block_mut(seq).instrs = rewritten;
    }
}

fn checks_before(instr: &Instr, spares: &mut ScratchLocals, checks: AddressChecks) -> Vec<Instr> {
    let get = |local| Instr::LocalGet(ir::LocalGet { local });
    let set = |local| Instr::LocalSet(ir::LocalSet { local });
    let call = |func| Instr::Call(ir::Call { func });
    let check_read = |offset: u64| [const_i32(offset as u32 as i32), call(checks.read)];
    let check_written =
        |offset: u64, size: Instr| [const_i32(offset as u32 as i32), size, call(checks.written)];
    match instr {
        Instr::Load(load) => check_read(load.arg.offset).to_vec(),
        Instr::Store(store) => {
            let value = spares.get(stored_type(store.kind), 0);
            let size = const_i32(store.kind.width() as i32);
            let mut instrs = vec![set(value)];
            instrs.extend(check_written(store.arg.offset, size));
            instrs.push(get(value));
            instrs
        }
        Instr::MemoryCopy(_) => {
            let (length, source) = (spares.get(ValType::I32, 0), spares.get(ValType::I32, 1));
            // Both ends are checked before either is reported.
            let mut instrs = vec![set(length), set(source), const_i32(0), call(checks.null)];
            instrs.push(get(source));
            instrs.extend(check_read(0));
            instrs.push(set(source));
            instrs.extend(check_written(0, get(length)));
            instrs.extend([get(source), get(length)]);
            instrs
        }
        Instr::MemoryFill(_) => {
            let (length, byte) = (spares.get(ValType::I32, 0), spares.get(ValType::I32, 1));
            let mut instrs = vec![set(length), set(byte)];
            instrs.extend(check_written(0, get(length)));
            instrs.push(get(byte));
            instrs.push(get(length));
            instrs
        }
        _ => Vec::new(),
    }
}

fn stored_type(kind: StoreKind) -> ValType {
    match kind {
        StoreKind::I32 { .. } | StoreKind::I32_8 { .. } | StoreKind::I32_16 { .. } => ValType::I32,
        StoreKind::I64 { .. }
        | StoreKind::I64_8 { .. }
        | StoreKind::I64_16 { .. }
        | StoreKind::I64_32 { .. } => ValType::I64,
        StoreKind::F32 => ValType::F32,
        StoreKind::F64 => ValType::F64,
        StoreKind::V128 => ValType::V128,
    }
}
