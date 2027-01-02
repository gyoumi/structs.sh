//! The `list` and `start` annotations, and an `op` argument of type `root`,
//! in the `structs.visual` section `instrument(wasm, source)` adds. See
//! "`linked_list.c`, and a session with a list (step 5b)" in
//! docs/structs-compiler.md. Their errors are in visual_list_errors.rs.

mod common;

use common::{
    BST, BST_C, LINKED_LIST, LIST, LIST_C, LIST_TYPEDEF, LIST_TYPEDEF_C, TREE, TREE_AND_LIST,
    TREE_AND_LIST_C, annotated, custom_sections,
};
use serde_json::{Value, json};
use structs_instrumenter::instrument;

fn section_of(wasm: &[u8], source: &str, what: &str) -> Value {
    let output = instrument(wasm, source)
        .unwrap_or_else(|error| panic!("{what}: instrument() should succeed, but failed: {error}"));
    let sections = custom_sections(&output, "structs.visual");
    assert_eq!(
        sections.len(),
        1,
        "{what}: there should be one structs.visual section"
    );
    serde_json::from_str(&sections[0]).unwrap_or_else(|error| {
        panic!(
            "{what}: structs.visual should be JSON, but: {error}; it was {}",
            sections[0]
        )
    })
}

/// The `code` and `lines` of the function whose definition starts with the line
/// `first` in `source`: up to the next line that is `}` alone.
fn definition(source: &str, first: &str) -> (String, Vec<usize>) {
    let all: Vec<&str> = source.lines().collect();
    let from = all
        .iter()
        .position(|line| line.starts_with(first))
        .unwrap_or_else(|| panic!("test setup: no line starts with {first:?}"));
    let to = from
        + all[from..]
            .iter()
            .position(|line| *line == "}")
            .unwrap_or_else(|| panic!("test setup: no `}}` after {first:?}"));
    let code = all[from..=to].join("\n");
    (code, (from + 1..=to + 1).collect())
}

fn op_json(
    source: &str,
    first: &str,
    function: &str,
    label: &str,
    arguments: &[&str],
    root_at: usize,
) -> Value {
    let (code, lines) = definition(source, first);
    let mut params: Vec<&str> = arguments.iter().map(|_| "int").collect();
    params.insert(root_at, "root");
    let arguments: Vec<Value> = arguments
        .iter()
        .map(|name| json!({ "name": name, "type": "int" }))
        .collect();
    json!({
        "function": function,
        "label": label,
        "arguments": arguments,
        "params": params,
        "rootAt": root_at,
        "code": code,
        "lines": lines,
    })
}

const NODE_LIST: &str = "struct node";

#[test]
fn a_list_with_start_and_root_arguments_gets_the_section_the_spec_shows() {
    let annotations = [
        LIST,
        "//@structs start(create_new_list)",
        r#"//@structs op(prepend, "Prepend", value: int, list: root)"#,
        r#"//@structs op(search, "Search", value: int, list: root)"#,
    ];
    let source = annotated(&annotations, LIST_C);
    let what = "LIST_C with list, start(create_new_list) and op(prepend) and op(search), each `value: int, list: root`, on lines 1-4";

    assert_eq!(
        section_of(LINKED_LIST, &source, what),
        json!({
            "tree": null,
            "root": null,
            "list": { "struct": NODE_LIST, "value": "value", "next": "next" },
            "array": null,
            "start": "create_new_list",
            "operations": [
                op_json(&source, "void prepend(", "prepend", "Prepend", &["value"], 1),
                op_json(&source, "int search(", "search", "Search", &["value"], 1),
            ],
        }),
        "{what}: structs.visual, with rootAt 1 (the list is the second parameter) and only value in arguments"
    );
}

#[test]
fn a_root_argument_can_be_first_in_the_middle_or_last() {
    let rows: [(&str, &str, &str, &[&str], usize); 5] = [
        (
            "the root first, before two ints",
            r#"//@structs op(move, "Move", list: root, from: int, to: int)"#,
            "move",
            &["from", "to"],
            0,
        ),
        (
            "the root in the middle of two ints",
            r#"//@structs op(move, "Move", from: int, list: root, to: int)"#,
            "move",
            &["from", "to"],
            1,
        ),
        (
            "the root last, after two ints",
            r#"//@structs op(move, "Move", from: int, to: int, list: root)"#,
            "move",
            &["from", "to"],
            2,
        ),
        (
            "the root alone",
            r#"//@structs op(size, "Size", list: root)"#,
            "size",
            &[],
            0,
        ),
        (
            "no root argument, with spaces around root's type",
            r#"//@structs op( move , "Move" , from : int , to : int )"#,
            "move",
            &["from", "to"],
            0,
        ),
    ];
    for (what, annotation, function, arguments, root_at) in rows {
        let source = annotated(&[annotation], LIST_C);
        let first = format!(
            "{} {function}(",
            if function == "size" { "int" } else { "void" }
        );
        let label = if function == "size" { "Size" } else { "Move" };
        let what = format!("LIST_C with {what}: {annotation}");
        assert_eq!(
            section_of(LINKED_LIST, &source, &what)["operations"],
            json!([op_json(
                &source, &first, function, label, arguments, root_at
            )]),
            "{what}: operations, rootAt being the root's place among the parameters from 0, and arguments only the ints"
        );
    }
    let spaced = annotated(
        &[r#"//@structs op(move, "Move", from: int,   list :  root  , to: int)"#],
        LIST_C,
    );
    let what = "LIST_C with `list :  root  ` spaced out in the middle of op(move)";
    assert_eq!(
        section_of(LINKED_LIST, &spaced, what)["operations"][0]["rootAt"],
        json!(1),
        "{what}: rootAt"
    );
}

#[test]
fn list_parts_can_be_in_any_order_and_name_a_typedef() {
    let list = |struct_name: &str, value: &str, next: &str| json!({ "struct": struct_name, "value": value, "next": next });
    let rows = [
        (
            "spaces between the parts",
            LINKED_LIST,
            annotated(
                &["  //@structs   list (  struct node ,value:value,   next :  next  )   "],
                LIST_C,
            ),
            list("struct node", "value", "next"),
        ),
        (
            "next before value",
            LINKED_LIST,
            annotated(
                &["//@structs list(struct node, next: next, value: value)"],
                LIST_C,
            ),
            list("struct node", "value", "next"),
        ),
        (
            "naming List, a typedef of struct lnode",
            LIST_TYPEDEF,
            annotated(
                &["//@structs list(List, value: item, next: link)"],
                LIST_TYPEDEF_C,
            ),
            list("struct lnode", "item", "link"),
        ),
        (
            "naming struct lnode, which List is a typedef of, next first",
            LIST_TYPEDEF,
            annotated(
                &["//@structs list(struct lnode, next: link, value: item)"],
                LIST_TYPEDEF_C,
            ),
            list("struct lnode", "item", "link"),
        ),
    ];
    for (what, wasm, source, expected) in rows {
        let what = format!("{what}: {}", source.lines().next().unwrap_or(""));
        assert_eq!(
            section_of(wasm, &source, &what),
            json!({ "tree": null, "root": null, "list": expected, "array": null, "start": null, "operations": [] }),
            "{what}: structs.visual, list.struct being the struct's own name"
        );
    }
}

#[test]
fn start_alone_gives_its_function() {
    let source = annotated(&["//@structs   start(  create_new_list )"], LIST_C);
    let what = "LIST_C with only `//@structs   start(  create_new_list )` on line 1";
    assert_eq!(
        section_of(LINKED_LIST, &source, what),
        json!({ "tree": null, "root": null, "list": null, "array": null, "start": "create_new_list", "operations": [] }),
        "{what}: structs.visual"
    );
}

#[test]
fn a_program_can_have_a_tree_and_a_list() {
    let annotations = [
        "//@structs tree(struct tnode, value: key, left: left, right: right)",
        "//@structs list(struct lnode, value: value, next: next)",
        "//@structs root(root)",
        r#"//@structs op(push, "Push", value: int)"#,
    ];
    let source = annotated(&annotations, TREE_AND_LIST_C);
    let what = "e2e/programs/tree_and_list.c with tree(struct tnode), list(struct lnode), root(root) and op(push) on lines 1-4";
    assert_eq!(
        section_of(TREE_AND_LIST, &source, what),
        json!({
            "tree": { "struct": "struct tnode", "value": "key", "left": "left", "right": "right" },
            "root": "root",
            "list": { "struct": "struct lnode", "value": "value", "next": "next" },
            "array": null,
            "start": null,
            "operations": [op_json(&source, "struct lnode *push(", "push", "Push", &["value"], 0)],
        }),
        "{what}: structs.visual, with both tree and list"
    );
    let reversed = annotated(&[annotations[1], annotations[0]], TREE_AND_LIST_C);
    let what = "tree_and_list.c with list on line 1 and tree on line 2";
    let section = section_of(TREE_AND_LIST, &reversed, what);
    assert_eq!(
        (&section["tree"]["struct"], &section["list"]["struct"]),
        (&json!("struct tnode"), &json!("struct lnode")),
        "{what}: tree.struct and list.struct"
    );
}

#[test]
fn todays_annotations_give_the_same_section_plus_the_new_keys() {
    let annotations = [
        TREE,
        "//@structs root(tree)",
        r#"//@structs op(insert, "Insert", value: int)"#,
    ];
    let source = annotated(&annotations, BST_C);
    let what = "bst.c with tree, root and op(insert) on lines 1-3, nothing new";
    let section = section_of(BST, &source, what);
    let keys: Vec<&String> = section.as_object().unwrap().keys().collect();
    assert_eq!(
        keys,
        ["array", "list", "operations", "root", "start", "tree"],
        "{what}: the section's keys (sorted)"
    );
    assert_eq!(
        (&section["list"], &section["array"], &section["start"]),
        (&Value::Null, &Value::Null, &Value::Null),
        "{what}: list, array and start are null when not annotated"
    );
    let operation_keys: Vec<&String> = section["operations"][0]
        .as_object()
        .unwrap()
        .keys()
        .collect();
    assert_eq!(
        operation_keys,
        [
            "arguments",
            "code",
            "function",
            "label",
            "lines",
            "params",
            "rootAt"
        ],
        "{what}: op(insert)'s keys (sorted)"
    );
    assert_eq!(
        section["operations"][0]["params"],
        json!(["root", "int"]),
        "{what}: op(insert) has no root/data/size argument, so params gets an implicit leading root"
    );
    assert_eq!(
        section["operations"][0]["rootAt"],
        json!(0),
        "{what}: op(insert) has no root argument, so rootAt is 0"
    );
}
