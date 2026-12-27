//! The `structs.visual` section, from the source's `//@structs` annotations.

mod annotation;
mod definition;
mod json;
mod node_type;
mod scan;
mod tokens;

use std::collections::HashSet;
use std::ops::RangeInclusive;

use annotation::{Annotation, ParamKind};
use scan::Placement;

use crate::dwarf::DebugInfo;

struct VisualSection {
    tree: Option<annotation::Tree>,
    list: Option<annotation::List>,
    array: Option<annotation::Array>,
    root: Option<String>,
    start: Option<String>,
    operations: Vec<Operation>,
    shown: Vec<Shown>,
}

/// A `code` annotation: what its operation shows, and the line it's on.
struct Shown {
    operation: String,
    code: String,
    lines: Vec<usize>,
    line: usize,
}

struct Operation {
    op: annotation::Op,
    code: String,
    lines: Vec<usize>,
    line: usize,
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
        list: None,
        array: None,
        root: None,
        start: None,
        operations: Vec::new(),
        shown: Vec::new(),
    };
    for found in &source.scanned.annotations {
        section
            .add(found, &source, info)
            .map_err(|message| format!("line {}: {message}", found.line))?;
    }
    section.check_array()?;
    section.show_code()?;
    Ok(Some(json::write(&section)))
}

impl VisualSection {
    /// `data`, `size` and `code` only mean something for an array.
    fn check_array(&self) -> Result<(), String> {
        if self.array.is_some() {
            return Ok(());
        }
        let needs_array = |line: usize, what: String| {
            Err(format!(
                "line {line}: {what}, which needs an `array` annotation"
            ))
        };
        for Operation { op, line, .. } in &self.operations {
            if op
                .params
                .iter()
                .any(|param| matches!(param, ParamKind::Data | ParamKind::Size))
            {
                return needs_array(*line, format!("`{}` uses `data` or `size`", op.function));
            }
        }
        match self.shown.first() {
            Some(shown) => needs_array(shown.line, format!("`{}` has a `code`", shown.operation)),
            None => Ok(()),
        }
    }

    /// Gives each operation with a `code` annotation the code that names.
    fn show_code(&mut self) -> Result<(), String> {
        for shown in std::mem::take(&mut self.shown) {
            let operation = self
                .operations
                .iter_mut()
                .find(|o| o.op.function == shown.operation)
                .ok_or_else(|| {
                    format!(
                        "line {}: `code` is for `{}`, which has no `op` annotation",
                        shown.line, shown.operation
                    )
                })?;
            operation.code = shown.code;
            operation.lines = shown.lines;
        }
        Ok(())
    }

    fn add(
        &mut self,
        found: &scan::Annotation,
        source: &Source,
        info: &DebugInfo,
    ) -> Result<(), String> {
        if found.placement == Placement::SharedLine {
            return Err(format!(
                "`//@structs {}` needs a line of its own",
                found.text
            ));
        }
        match annotation::parse(&found.text)? {
            Annotation::Tree(tree) => {
                if self.tree.is_some() {
                    return Err("a second `tree`; only one is allowed".to_string());
                }
                let parts = [
                    ("value", tree.value.as_str()),
                    ("left", &tree.left),
                    ("right", &tree.right),
                ];
                let type_name = node_type::check(&tree.type_name, &parts, &info.types)?;
                self.tree = Some(annotation::Tree { type_name, ..tree });
            }
            Annotation::List(list) => {
                if self.list.is_some() {
                    return Err("a second `list`; only one is allowed".to_string());
                }
                let parts = [("value", list.value.as_str()), ("next", &list.next)];
                let type_name = node_type::check(&list.type_name, &parts, &info.types)?;
                self.list = Some(annotation::List { type_name, ..list });
            }
            Annotation::Array(array) => {
                if self.array.is_some() {
                    return Err("a second `array`; only one is allowed".to_string());
                }
                let parts = [("data", array.data.as_str()), ("size", &array.size)];
                let type_name = node_type::check(&array.type_name, &parts, &info.types)?;
                self.array = Some(annotation::Array { type_name, ..array });
            }
            Annotation::Root(root) => {
                if self.root.is_some() {
                    return Err("a second `root`; only one is allowed".to_string());
                }
                self.root = Some(root);
            }
            Annotation::Start(function) => {
                if self.start.is_some() {
                    return Err("a second `start`; only one is allowed".to_string());
                }
                source.definition(&function)?;
                self.start = Some(function);
            }
            Annotation::Op(op) => {
                if self.operations.iter().any(|o| o.op.function == op.function) {
                    return Err(format!("a second `op` for `{}`", op.function));
                }
                let (code, lines) = source.excerpt(source.definition(&op.function)?);
                self.operations.push(Operation {
                    op,
                    code,
                    lines,
                    line: found.line,
                });
            }
            Annotation::Code(operation, functions) => {
                if self.shown.iter().any(|s| s.operation == operation) {
                    return Err(format!("a second `code` for `{operation}`"));
                }
                let excerpts = functions
                    .iter()
                    .map(|function| Ok(source.excerpt(source.definition(function)?)))
                    .collect::<Result<Vec<_>, String>>()?;
                let (code, lines): (Vec<_>, Vec<_>) = excerpts.into_iter().unzip();
                self.shown.push(Shown {
                    operation,
                    code: code.join("\n"),
                    lines: lines.concat(),
                    line: found.line,
                });
            }
        }
        Ok(())
    }
}

impl Source<'_> {
    fn definition(&self, function: &str) -> Result<RangeInclusive<usize>, String> {
        definition::find(&self.scanned.code, function)
            .ok_or_else(|| format!("the source doesn't define `{function}`"))
    }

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
