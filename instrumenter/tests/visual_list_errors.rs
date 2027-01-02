//! A `list`, `start` or `root` argument that can't be used makes
//! `instrument(wasm, source)` fail with an error that starts `line N: `. See
//! "`linked_list.c`, and a session with a list (step 5b)" in
//! docs/structs-compiler.md.

mod common;

use common::{LINKED_LIST, LIST, LIST_C, LIST_TYPEDEF, LIST_TYPEDEF_C, annotated};
use structs_instrumenter::instrument;

/// `instrument(wasm, source)` should fail with an error starting `line {line}: `
/// that contains each of `names`.
fn check(what: &str, wasm: &[u8], source: &str, line: usize, names: &[&str]) {
    let error = match instrument(wasm, source) {
        Ok(_) => {
            panic!("{what}: instrument() should fail with \"line {line}: ...\", but succeeded")
        }
        Err(error) => error,
    };
    assert!(
        error.starts_with(&format!("line {line}: ")),
        "{what}: the error should start with \"line {line}: \"; got {error:?}"
    );
    for name in names {
        assert!(
            error.contains(name),
            "{what}: the error should name {name:?}; got {error:?}"
        );
    }
}

/// LIST_C with list and start on lines 1 and 2 and `bad` on line 3.
fn third_line(bad: &str) -> String {
    annotated(&[LIST, "//@structs start(create_new_list)", bad], LIST_C)
}

#[test]
fn a_list_needs_each_part_once_and_known_names() {
    // (what, wasm, program, annotation, what the error names)
    type Row<'a> = (&'a str, &'a [u8], &'a str, &'a str, &'a str);
    let rows: [Row; 8] = [
        (
            "missing its next part",
            LINKED_LIST,
            LIST_C,
            "//@structs list(struct node, value: value)",
            "next",
        ),
        (
            "missing its value part",
            LINKED_LIST,
            LIST_C,
            "//@structs list(struct node, next: next)",
            "value",
        ),
        (
            "with its next part twice",
            LINKED_LIST,
            LIST_C,
            "//@structs list(struct node, value: value, next: next, next: next)",
            "next",
        ),
        (
            "with an unknown part, prev",
            LINKED_LIST,
            LIST_C,
            "//@structs list(struct node, value: value, next: next, prev: next)",
            "prev",
        ),
        (
            "with a tree's part, left",
            LINKED_LIST,
            LIST_C,
            "//@structs list(struct node, value: value, next: next, left: next)",
            "left",
        ),
        (
            "naming struct lnode, which linked_list.wasm doesn't have",
            LINKED_LIST,
            LIST_C,
            "//@structs list(struct lnode, value: value, next: next)",
            "lnode",
        ),
        (
            "naming link, a field linked_list.wasm's struct node doesn't have",
            LINKED_LIST,
            LIST_C,
            "//@structs list(struct node, value: value, next: link)",
            "link",
        ),
        (
            "naming Node, a typedef list_typedef.wasm doesn't have",
            LIST_TYPEDEF,
            LIST_TYPEDEF_C,
            "//@structs list(Node, value: item, next: link)",
            "Node",
        ),
    ];
    for (what, wasm, program, bad, names) in rows {
        check(
            &format!("list {what}, on line 1: {bad}"),
            wasm,
            &annotated(&[bad], program),
            1,
            &[names],
        );
    }
}

#[test]
fn list_and_start_can_each_be_annotated_once() {
    check(
        "a second list, on line 3",
        LINKED_LIST,
        &third_line(LIST),
        3,
        &["list"],
    );
    check(
        "a second start, naming the same function, on line 3",
        LINKED_LIST,
        &third_line("//@structs start(create_new_list)"),
        3,
        &["start"],
    );
    check(
        "a second start, naming another function, on line 3",
        LINKED_LIST,
        &third_line("//@structs start(size)"),
        3,
        &["start"],
    );
}

#[test]
fn start_needs_a_function_the_source_defines() {
    check(
        "start(make_list), a function LIST_C doesn't have, on line 2",
        LINKED_LIST,
        &annotated(&[LIST, "//@structs start(make_list)"], LIST_C),
        2,
        &["make_list"],
    );
    check(
        "start(malloc), which LIST_C calls but doesn't define, on line 2",
        LINKED_LIST,
        &annotated(&[LIST, "//@structs start(malloc)"], LIST_C),
        2,
        &["malloc"],
    );
    check(
        "start(empty_list), which the source only declares (a prototype at the end), on line 2",
        LINKED_LIST,
        &format!(
            "{}struct list *empty_list(void);\n",
            annotated(&[LIST, "//@structs start(empty_list)"], LIST_C)
        ),
        2,
        &["empty_list"],
    );
    check(
        "start() naming nothing, on line 2",
        LINKED_LIST,
        &annotated(&[LIST, "//@structs start()"], LIST_C),
        2,
        &[],
    );
    check(
        "start(1list), a name starting with a digit, on line 2",
        LINKED_LIST,
        &annotated(&[LIST, "//@structs start(1list)"], LIST_C),
        2,
        &[],
    );
    check(
        "start(create_new_list) with text after it, on line 2",
        LINKED_LIST,
        &annotated(&[LIST, "//@structs start(create_new_list) extra"], LIST_C),
        2,
        &[],
    );
}

#[test]
fn an_op_can_have_one_root_argument() {
    check(
        "an op with two root arguments, on line 3",
        LINKED_LIST,
        &third_line(r#"//@structs op(move, "Move", a: root, from: int, b: root)"#),
        3,
        &["root"],
    );
    check(
        "an op with root arguments next to each other, on line 3",
        LINKED_LIST,
        &third_line(r#"//@structs op(size, "Size", list: root, other: root)"#),
        3,
        &["root"],
    );
}

#[test]
fn another_argument_type_names_supported_types() {
    for (what, bad, names) in [
        (
            "a float argument",
            r#"//@structs op(prepend, "Prepend", value: float, list: root)"#,
            "float",
        ),
        (
            "a struct list * argument",
            r#"//@structs op(prepend, "Prepend", value: int, list: struct list *)"#,
            "struct",
        ),
    ] {
        check(
            &format!(
                "an op with {what}, on line 3: {bad}; the error says int, root, data and size are supported"
            ),
            LINKED_LIST,
            &third_line(bad),
            3,
            &[names, "int", "root", "data", "size"],
        );
    }
}
