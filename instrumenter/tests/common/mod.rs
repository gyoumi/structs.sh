//! Fixtures and helpers shared by visual.rs and visual_errors.rs.
//!
//! The struct and field names in an annotation are checked against the wasm's
//! debug info, and everything else against the source text, so one fixture is
//! paired with many sources (see fixtures/README.md).

use wasmparser::{Parser, Payload};

/// e2e/programs/bst.c compiled: `struct node { int value; struct node *left, *right; }`.
pub const BST: &[u8] = include_bytes!("../fixtures/bst.wasm");
pub const BST_C: &str = include_str!("../../../e2e/programs/bst.c");
/// fixtures/tree_typedef.c compiled: `typedef struct tnode { int key; struct tnode *lo, *hi; } Tree`.
pub const TREE_TYPEDEF: &[u8] = include_bytes!("../fixtures/tree_typedef.wasm");
pub const TREE_TYPEDEF_C: &str = include_str!("../fixtures/tree_typedef.c");
/// A program with bst.c's struct, full of braces, quotes and `//@structs`
/// text in strings and comments. Tests use its line numbers.
pub const ANNOTATED_BST_C: &str = include_str!("../fixtures/annotated_bst.c");

pub const TREE: &str = "//@structs tree(struct node, value: value, left: left, right: right)";

/// `program` with `annotations` as its first lines.
pub fn annotated(annotations: &[&str], program: &str) -> String {
    format!("{}\n{program}", annotations.join("\n"))
}

/// The custom sections named `name`, as text.
#[allow(dead_code)]
pub fn custom_sections(wasm: &[u8], name: &str) -> Vec<String> {
    let mut found = Vec::new();
    for payload in Parser::new(0).parse_all(wasm) {
        if let Payload::CustomSection(section) = payload.expect("a readable module")
            && section.name() == name
        {
            found.push(String::from_utf8(section.data().to_vec()).unwrap());
        }
    }
    found
}
