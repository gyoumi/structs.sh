//! `structs.written(address, size)` (docs/structs-compiler.md, section 12):
//! called before every store, and for the destination of every `memory.copy`
//! and `memory.fill`, in every function, the C library's too. The fill of a
//! function's frame, which the instrumenter adds, isn't reported, and `calloc`
//! reports its whole allocation right after `structs.allocated`.
//!
//! These tests read the instrumented module. Which address and size each call
//! passes, and that writes to the stack and through NULL aren't reported, is
//! tested by running programs: see
//! client/src/Services/debugger/wasm/run.writes.test.ts.

use std::collections::{HashMap, HashSet};

use structs_instrumenter::instrument;
use walrus::ir::Instr;
use walrus::{FunctionId, ImportKind, LocalFunction, Module, ValType};

/// Programs compiled as the browser compiles them (see fixtures/README.md).
/// writes.wasm stores 1, 2, 4 and 8 bytes, copies a struct with memory.copy,
/// and links calloc, memset, strcpy, scanf and fread.
const FIXTURES: [(&str, &[u8]); 5] = [
    ("hello", include_bytes!("fixtures/hello.wasm")),
    ("functions", include_bytes!("fixtures/functions.wasm")),
    ("linked_list", include_bytes!("fixtures/linked_list.wasm")),
    ("bst", include_bytes!("fixtures/bst.wasm")),
    ("writes", include_bytes!("fixtures/writes.wasm")),
];

const WRITES: &[u8] = include_bytes!("fixtures/writes.wasm");

fn parse(name: &str, wasm: &[u8]) -> Module {
    Module::from_buffer(wasm)
        .unwrap_or_else(|error| panic!("{name}: walrus couldn't read the module: {error}"))
}

fn instrumented(name: &str, wasm: &[u8]) -> Module {
    let output = instrument(wasm, "")
        .unwrap_or_else(|error| panic!("{name}.wasm: instrument() failed: {error}"));
    parse(&format!("{name}.wasm instrumented"), &output)
}

fn imported_function(module: &Module, module_name: &str, name: &str) -> Option<FunctionId> {
    module.imports.iter().find_map(|import| match import.kind {
        ImportKind::Function(id) if import.module == module_name && import.name == name => Some(id),
        _ => None,
    })
}

/// The functions a module defines, by name. A function with no name, such
/// as one the instrumenter adds, isn't in it.
fn named_functions(module: &Module) -> HashMap<String, FunctionId> {
    module
        .funcs
        .iter_local()
        .filter_map(|(id, _)| module.funcs.get(id).name.clone().map(|name| (name, id)))
        .collect()
}

/// Each instruction of a function, by the block it's in, nested blocks after.
fn blocks(function: &LocalFunction) -> Vec<Vec<Instr>> {
    let mut found = Vec::new();
    let mut pending = vec![function.entry_block()];
    while let Some(seq) = pending.pop() {
        let instrs: Vec<Instr> = function
            .block(seq)
            .instrs
            .iter()
            .map(|(instr, _)| instr.clone())
            .collect();
        for instr in &instrs {
            match instr {
                Instr::Block(block) => pending.push(block.seq),
                Instr::Loop(block) => pending.push(block.seq),
                Instr::IfElse(branches) => {
                    pending.push(branches.consequent);
                    pending.push(branches.alternative);
                }
                _ => {}
            }
        }
        found.push(instrs);
    }
    found
}

fn calls(function: &LocalFunction) -> Vec<FunctionId> {
    blocks(function)
        .into_iter()
        .flatten()
        .filter_map(|instr| match instr {
            Instr::Call(call) => Some(call.func),
            _ => None,
        })
        .collect()
}

/// `structs.written` and the functions the instrumenter added (the ones
/// `original` doesn't name) that call it, directly or through each other.
/// A call to one of them reports a write.
fn reporters(module: &Module, original: &HashSet<String>) -> HashSet<FunctionId> {
    let mut found: HashSet<FunctionId> = imported_function(module, "structs", "written")
        .into_iter()
        .collect();
    let added: Vec<(FunctionId, Vec<FunctionId>)> = module
        .funcs
        .iter_local()
        .filter(|(id, _)| {
            module
                .funcs
                .get(*id)
                .name
                .as_ref()
                .is_none_or(|name| !original.contains(name))
        })
        .map(|(id, function)| (id, calls(function)))
        .collect();
    loop {
        let before = found.len();
        for (id, called) in &added {
            if called.iter().any(|callee| found.contains(callee)) {
                found.insert(*id);
            }
        }
        if found.len() == before {
            return found;
        }
    }
}

fn is_write(instr: &Instr) -> Option<&'static str> {
    match instr {
        Instr::Store(_) => Some("store"),
        Instr::MemoryCopy(_) => Some("memory.copy"),
        Instr::MemoryFill(_) => Some("memory.fill"),
        _ => None,
    }
}

/// How many of each kind of write a function has, as "store" -> 12.
type WriteCounts = HashMap<&'static str, usize>;

/// A function's writes: those with a call that reports a write between them
/// and the write (or the block's start) before them, and those without.
fn writes(function: &LocalFunction, reporting: &HashSet<FunctionId>) -> (WriteCounts, WriteCounts) {
    let (mut reported, mut unreported) = (WriteCounts::new(), WriteCounts::new());
    for block in blocks(function) {
        let mut reported_since_last_write = false;
        for instr in &block {
            if let Instr::Call(call) = instr
                && reporting.contains(&call.func)
            {
                reported_since_last_write = true;
            }
            if let Some(kind) = is_write(instr) {
                let counts = if reported_since_last_write {
                    &mut reported
                } else {
                    &mut unreported
                };
                *counts.entry(kind).or_default() += 1;
                reported_since_last_write = false;
            }
        }
    }
    (reported, unreported)
}

fn total(counts: &WriteCounts) -> usize {
    counts.values().sum()
}

fn all_writes(function: &LocalFunction) -> WriteCounts {
    let (reported, unreported) = writes(function, &HashSet::new());
    let mut all = reported;
    for (kind, count) in unreported {
        *all.entry(kind).or_default() += count;
    }
    all
}

fn sorted(counts: &WriteCounts) -> Vec<(&'static str, usize)> {
    let mut list: Vec<_> = counts.iter().map(|(kind, count)| (*kind, *count)).collect();
    list.sort();
    list
}

#[test]
fn structs_written_takes_the_address_and_the_size() {
    for (name, wasm) in FIXTURES {
        let module = instrumented(name, wasm);
        let written = imported_function(&module, "structs", "written").unwrap_or_else(|| {
            panic!("{name}.wasm: after instrumenting, the module should import structs.written")
        });
        let ty = module.types.get(module.funcs.get(written).ty());
        assert_eq!(
            (ty.params(), ty.results()),
            (&[ValType::I32, ValType::I32][..], &[][..]),
            "{name}.wasm: structs.written should take two i32s (the address and the size in bytes) and return nothing"
        );
    }
}

#[test]
fn every_store_copy_and_fill_is_reported_in_every_function_the_c_librarys_too() {
    for (name, wasm) in FIXTURES {
        let original = parse(name, wasm);
        let before = named_functions(&original);
        let names: HashSet<String> = before.keys().cloned().collect();
        let module = instrumented(name, wasm);
        let reporting = reporters(&module, &names);
        let after = named_functions(&module);

        let mut wrong = Vec::new();
        let mut checked = 0;
        let mut names_sorted: Vec<&String> = before.keys().collect();
        names_sorted.sort();
        for function_name in names_sorted {
            let expected = all_writes(
                original
                    .funcs
                    .get(before[function_name])
                    .kind
                    .unwrap_local(),
            );
            if total(&expected) == 0 {
                continue;
            }
            checked += 1;
            let Some(&id) = after.get(function_name) else {
                wrong.push(format!("{function_name}: missing after instrumenting"));
                continue;
            };
            let (reported, _) = writes(module.funcs.get(id).kind.unwrap_local(), &reporting);
            if sorted(&reported) != sorted(&expected) {
                wrong.push(format!(
                    "{function_name}: has {:?} before instrumenting, but {:?} reported after",
                    sorted(&expected),
                    sorted(&reported)
                ));
            }
        }
        assert!(
            checked > 0,
            "{name}.wasm: should have functions that write to memory"
        );
        assert!(
            wrong.is_empty(),
            "{name}.wasm: every store, memory.copy and memory.fill should have a call reporting it (structs.written, \
             or a function the instrumenter added that calls it) after the write before it. Functions where the \
             writes reported differ from the writes the function has:\n  {}",
            wrong.join("\n  ")
        );
    }
}

#[test]
fn only_the_frame_fill_the_instrumenter_adds_goes_unreported() {
    for (name, wasm) in FIXTURES {
        let original = parse(name, wasm);
        let names: HashSet<String> = named_functions(&original).keys().cloned().collect();
        let module = instrumented(name, wasm);
        let reporting = reporters(&module, &names);

        let mut unexpected = Vec::new();
        let mut frame_fills = 0;
        for (id, function) in module.funcs.iter_local() {
            let (_, unreported) = writes(function, &reporting);
            for (kind, count) in sorted(&unreported) {
                if kind == "memory.fill" {
                    frame_fills += count;
                } else {
                    let function_name = module.funcs.get(id).name.clone().unwrap_or_default();
                    unexpected.push(format!("{function_name}: {count} {kind}"));
                }
            }
        }
        unexpected.sort();
        assert_eq!(
            unexpected,
            Vec::<String>::new(),
            "{name}.wasm instrumented: writes with no call reporting them, other than the memory.fill of a frame"
        );
        let functions = original.funcs.iter_local().count();
        assert!(
            frame_fills <= functions,
            "{name}.wasm instrumented: unreported memory.fills ({frame_fills}) should be at most one per function \
             ({functions} functions), the fill of its frame"
        );
    }
}

#[test]
fn the_frame_fill_is_not_reported() {
    // writes.wasm's main has a frame, so it starts by filling it with 0xAA.
    let original = parse("writes", WRITES);
    let names: HashSet<String> = named_functions(&original).keys().cloned().collect();
    let main_before = original
        .funcs
        .get(named_functions(&original)["__original_main"])
        .kind
        .unwrap_local();
    let module = instrumented("writes", WRITES);
    let reporting = reporters(&module, &names);
    let main = module
        .funcs
        .get(named_functions(&module)["__original_main"])
        .kind
        .unwrap_local();
    let fills_before = all_writes(main_before)
        .get("memory.fill")
        .copied()
        .unwrap_or(0);
    let (reported, unreported) = writes(main, &reporting);
    assert_eq!(
        (
            reported.get("memory.fill").copied().unwrap_or(0),
            unreported.get("memory.fill").copied().unwrap_or(0)
        ),
        (fills_before, 1),
        "writes.wasm main (__original_main): memory.fills reported and not reported. It has {fills_before} of its own, \
         each reported, and the instrumenter adds one to fill its frame, which isn't"
    );
}

#[test]
fn calloc_reports_its_whole_allocation_right_after_structs_allocated() {
    let original = parse("writes", WRITES);
    let names: HashSet<String> = named_functions(&original).keys().cloned().collect();
    let module = instrumented("writes", WRITES);
    let reporting = reporters(&module, &names);
    let allocated = imported_function(&module, "structs", "allocated")
        .expect("writes.wasm instrumented: imports structs.allocated");
    let functions = named_functions(&module);
    let callocs: Vec<&str> = ["calloc", "dlcalloc"]
        .into_iter()
        .filter(|name| functions.contains_key(*name))
        .collect();
    assert!(
        !callocs.is_empty(),
        "writes.wasm: should define calloc (or dlcalloc); it defines {:?}",
        {
            let mut all: Vec<_> = functions.keys().collect();
            all.sort();
            all
        }
    );

    for calloc in callocs {
        let function = module.funcs.get(functions[calloc]).kind.unwrap_local();
        let next_calls: Vec<String> = blocks(function)
            .into_iter()
            .flat_map(|block| {
                let calls: Vec<FunctionId> = block
                    .iter()
                    .filter_map(|instr| match instr {
                        Instr::Call(call) => Some(call.func),
                        _ => None,
                    })
                    .collect();
                calls
                    .iter()
                    .enumerate()
                    .filter(|(_, callee)| **callee == allocated)
                    .map(|(at, _)| match calls.get(at + 1) {
                        Some(next) if reporting.contains(next) => "a write report".to_string(),
                        Some(next) => module
                            .funcs
                            .get(*next)
                            .name
                            .clone()
                            .unwrap_or("an unnamed function".into()),
                        None => "no call after it in its block".to_string(),
                    })
                    .collect::<Vec<_>>()
            })
            .collect();
        assert_eq!(
            next_calls,
            ["a write report"],
            "writes.wasm instrumented {calloc}: the call made next after its structs.allocated call. Memory from \
             calloc is 0 by definition, so the whole allocation is reported as written straight after"
        );
    }
}
