use std::collections::{BTreeMap, HashMap, HashSet};

use walrus::ir::{self, Instr, InstrLocId, InstrSeqId};
use walrus::{FunctionId, LocalFunction};

use super::const_i32;
use crate::dwarf::DebugInfo;

/// Statements that start on a `loop` instruction, by the loop's body. A
/// branch back to a loop goes to the start of its body, not to the `loop`
/// instruction, so their calls go there to run on every pass.
pub(super) fn loop_statements(
    function: &LocalFunction,
    sequences: &[InstrSeqId],
    statements: &BTreeMap<u32, usize>,
) -> HashMap<InstrSeqId, usize> {
    let mut found = HashMap::new();
    for &seq in sequences {
        for (instr, loc) in &function.block(seq).instrs {
            if let (Instr::Loop(body), Some(&statement)) = (instr, statements.get(&loc.data())) {
                found.insert(body.seq, statement);
            }
        }
    }
    found
}

pub(super) fn loop_bodies(
    function: &LocalFunction,
    sequences: &[InstrSeqId],
) -> HashSet<InstrSeqId> {
    sequences
        .iter()
        .flat_map(|&seq| &function.block(seq).instrs)
        .filter_map(|(instr, _)| match instr {
            Instr::Loop(body) => Some(body.seq),
            _ => None,
        })
        .collect()
}

pub(super) fn add_line_calls(
    function: &mut LocalFunction,
    seq: InstrSeqId,
    info: &DebugInfo,
    loop_start: Option<usize>,
    loops: &HashSet<InstrSeqId>,
    frame_base: &Instr,
    line: FunctionId,
) {
    let call_line = |statement: usize| {
        [
            (const_i32(statement as i32), InstrLocId::default()),
            (frame_base.clone(), InstrLocId::default()),
            (Instr::Call(ir::Call { func: line }), InstrLocId::default()),
        ]
    };
    let instrs = std::mem::take(&mut function.block_mut(seq).instrs);
    let mut rewritten = Vec::with_capacity(instrs.len());
    if let Some(statement) = loop_start {
        rewritten.extend(call_line(statement));
    }
    for (instr, loc) in instrs {
        if let Some(&statement) = info.statement_at_offset.get(&loc.data())
            && !matches!(instr, Instr::Loop(_))
            && !jumps_out_at_closing_brace(
                &instr,
                info.statements[statement].at_closing_brace,
                loops,
            )
        {
            rewritten.extend(call_line(statement));
        }
        rewritten.push((instr, loc));
    }
    function.block_mut(seq).instrs = rewritten;
}

/// The jump clang puts on a branch's `}` to go over its `else`. Nothing of the
/// user's runs there, so it gets no stop. A jump back to a loop keeps its call,
/// as the statement and time limits need one on every pass.
fn jumps_out_at_closing_brace(
    instr: &Instr,
    at_closing_brace: bool,
    loops: &HashSet<InstrSeqId>,
) -> bool {
    at_closing_brace && matches!(instr, Instr::Br(br) if !loops.contains(&br.block))
}
