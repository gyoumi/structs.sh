use std::collections::{HashMap, HashSet};

use walrus::ir::{self, BinaryOp, Instr, InstrLocId, StoreKind};
use walrus::{FunctionBuilder, FunctionId, LocalFunction, LocalId, Module, ModuleLocals, ValType};

use super::{const_i32, sequences};
use crate::Imports;

/// Lower addresses than this are a NULL dereference: wasm-ld puts a C
/// program's data at 1024 and above.
const LOWEST_VALID_ADDRESS: i32 = 1024;

/// The helpers called before each access: `read` for loads and a copy's
/// source, `written` for stores, fills and a copy's destination.
#[derive(Clone, Copy)]
struct AddressChecks {
    read: FunctionId,
    written: FunctionId,
}

/// Checks every access in `functions` for NULL, and in `reporting_reads`,
/// also reports each read to `structs.read` once it has passed its check.
pub(crate) fn add_null_checks_and_read_reports(
    module: &mut Module,
    functions: &[FunctionId],
    reporting_reads: &HashSet<FunctionId>,
    imports: &Imports,
) {
    let check = add_check_helper(module, imports.null, None);
    let check_and_report = add_check_helper(module, imports.null, Some(imports.read));
    for &id in functions {
        let checks = AddressChecks {
            read: if reporting_reads.contains(&id) {
                check_and_report
            } else {
                check
            },
            written: check,
        };
        let function = module.funcs.get_mut(id).kind.unwrap_local_mut();
        add_checks_to_function(function, &mut module.locals, checks);
    }
}

/// Adds `check(address, offset) -> address`, which calls `null` when
/// `address + offset` is below `LOWEST_VALID_ADDRESS`, and then `read`, if
/// given, with `address + offset`. The offset is the instruction's own:
/// clang reads a global as address 0 plus its offset.
fn add_check_helper(module: &mut Module, null: FunctionId, read: Option<FunctionId>) -> FunctionId {
    let address = module.locals.add(ValType::I32);
    let offset = module.locals.add(ValType::I32);
    let mut check = FunctionBuilder::new(
        &mut module.types,
        &[ValType::I32, ValType::I32],
        &[ValType::I32],
    );
    let mut body = check.func_body();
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
    if let Some(read) = read {
        body.local_get(address)
            .local_get(offset)
            .binop(BinaryOp::I32Add)
            .call(read);
    }
    body.local_get(address);
    check.finish(vec![address, offset], &mut module.funcs)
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

/// The address is under the stored value, so a store sets the value aside
/// first.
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
            let before = checks_before(&instr, &mut spares, checks);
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
    let call = |check: FunctionId, offset: u64| {
        [
            const_i32(offset as u32 as i32),
            Instr::Call(ir::Call { func: check }),
        ]
    };
    match instr {
        Instr::Load(load) => call(checks.read, load.arg.offset).to_vec(),
        Instr::Store(store) => {
            let value = spares.get(stored_type(store.kind), 0);
            let mut instrs = vec![Instr::LocalSet(ir::LocalSet { local: value })];
            instrs.extend(call(checks.written, store.arg.offset));
            instrs.push(Instr::LocalGet(ir::LocalGet { local: value }));
            instrs
        }
        Instr::MemoryCopy(_) => {
            let (length, source) = (spares.get(ValType::I32, 0), spares.get(ValType::I32, 1));
            let mut instrs = vec![
                Instr::LocalSet(ir::LocalSet { local: length }),
                Instr::LocalSet(ir::LocalSet { local: source }),
            ];
            instrs.extend(call(checks.written, 0));
            instrs.push(Instr::LocalGet(ir::LocalGet { local: source }));
            instrs.extend(call(checks.read, 0));
            instrs.push(Instr::LocalGet(ir::LocalGet { local: length }));
            instrs
        }
        Instr::MemoryFill(_) => {
            let (length, byte) = (spares.get(ValType::I32, 0), spares.get(ValType::I32, 1));
            let mut instrs = vec![
                Instr::LocalSet(ir::LocalSet { local: length }),
                Instr::LocalSet(ir::LocalSet { local: byte }),
            ];
            instrs.extend(call(checks.written, 0));
            instrs.push(Instr::LocalGet(ir::LocalGet { local: byte }));
            instrs.push(Instr::LocalGet(ir::LocalGet { local: length }));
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
