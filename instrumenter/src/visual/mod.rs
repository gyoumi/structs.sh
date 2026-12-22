//! The `structs.visual` section, from the source's `//@structs` annotations.

mod annotation;
mod definition;
mod json;
mod scan;
mod tree_type;

use std::collections::HashSet;
use std::ops::RangeInclusive;

use annotation::Annotation;
use scan::Placement;

use crate::dwarf::DebugInfo;

struct VisualSection {
    tree: Option<Tree>,
    root: Option<String>,
    operations: Vec<Operation>,
}

struct Tree {
    /// The struct's own name, seen through typedefs.
    struct_name: String,
    value: String,
    left: String,
    right: String,
}

struct Operation {
    op: annotation::Op,
    code: String,
    lines: Vec<usize>,
}

struct Source<'a> {
    lines: Vec<&'a str>,
    scanned: scan::Scanned,
    annotation_lines: HashSet<usize>,
}

/// The section's JSON, or None when the source has no annotations.
pub(crate) fn section_json(source: &str, info: &DebugInfo) -> Result<Option<String>, String> {
    let source = source.replace("\r\n", "\n");
    let scanned = scan::scan(&source);
    if scanned.annotations.is_empty() {
        return Ok(None);
    }
    let source = Source {
        lines: source.split('\n').collect(),
        annotation_lines: scanned.annotations.iter().map(|a| a.line).collect(),
        scanned,
    };
    let mut section = VisualSection {
        tree: None,
        root: None,
        operations: Vec::new(),
    };
    for found in &source.scanned.annotations {
        section
            .add(found, &source, info)
            .map_err(|message| format!("line {}: {message}", found.line))?;
    }
    Ok(Some(json::write(&section)))
}

impl VisualSection {
    fn add(
        &mut self,
        found: &scan::Annotation,
        source: &Source,
        info: &DebugInfo,
    ) -> Result<(), String> {
        if found.placement == Placement::AfterCode {
            return Err(format!(
                "`//@structs {}` shares its line with code; put it on a line of its own",
                found.text
            ));
        }
        match annotation::parse(&found.text)? {
            Annotation::Tree(tree) => {
                if self.tree.is_some() {
                    return Err("a second `tree`; only one is allowed".to_string());
                }
                self.tree = Some(tree_type::check(tree, &info.types)?);
            }
            Annotation::Root(root) => {
                if self.root.is_some() {
                    return Err("a second `root`; only one is allowed".to_string());
                }
                self.root = Some(root);
            }
            Annotation::Op(op) => {
                if self.operations.iter().any(|o| o.op.function == op.function) {
                    return Err(format!("a second `op` for `{}`", op.function));
                }
                let range = definition::find(&source.scanned.code, &op.function)
                    .ok_or_else(|| format!("the source doesn't define `{}`", op.function))?;
                let (code, lines) = source.excerpt(range);
                self.operations.push(Operation { op, code, lines });
            }
        }
        Ok(())
    }
}

impl Source<'_> {
    /// The text of `range`'s lines, leaving out annotations, and where each came from.
    fn excerpt(&self, range: RangeInclusive<usize>) -> (String, Vec<usize>) {
        let lines: Vec<usize> = range
            .filter(|line| !self.annotation_lines.contains(line))
            .collect();
        let code = lines
            .iter()
            .map(|&line| self.lines[line - 1])
            .collect::<Vec<_>>()
            .join("\n");
        (code, lines)
    }
}
