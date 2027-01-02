//! An `array` annotation or `data`/`size` argument that can't be used makes
//! `instrument(wasm, source)` fail with an error that starts `line N: `. See
//! "`sorting.c` for Bubble, Insertion and Selection, and `//@structs array`
//! (step 8a)" in docs/structs-compiler.md.

mod common;

use common::{
    LINKED_LIST, LIST_C, LIST_TYPEDEF, LIST_TYPEDEF_C, UNNAMED_STRUCTS, UNNAMED_STRUCTS_C,
    UNUSED_TYPEDEFS, UNUSED_TYPEDEFS_C, annotated,
};
use structs_instrumenter::instrument;

const ARRAY: &str = "//@structs array(struct node, data: next, size: value)";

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

/// LIST_C with array and start on lines 1 and 2 and `bad` on line 3.
fn third_line(bad: &str) -> String {
    annotated(&[ARRAY, "//@structs start(create_new_list)", bad], LIST_C)
}

#[test]
fn an_array_needs_each_part_once_and_known_names() {
    type Row<'a> = (&'a str, &'a [u8], &'a str, &'a str, &'a str);
    let rows: [Row; 9] = [
        (
            "missing its size part",
            LINKED_LIST,
            LIST_C,
            "//@structs array(struct node, data: next)",
            "size",
        ),
        (
            "missing its data part",
            LINKED_LIST,
            LIST_C,
            "//@structs array(struct node, size: value)",
            "data",
        ),
        (
            "with its data part twice",
            LINKED_LIST,
            LIST_C,
            "//@structs array(struct node, data: next, size: value, data: next)",
            "data",
        ),
        (
            "with its size part twice",
            LINKED_LIST,
            LIST_C,
            "//@structs array(struct node, data: next, size: value, size: value)",
            "size",
        ),
        (
            "with an unknown part, capacity",
            LINKED_LIST,
            LIST_C,
            "//@structs array(struct node, data: next, size: value, capacity: value)",
            "capacity",
        ),
        (
            "with a list part, next",
            LINKED_LIST,
            LIST_C,
            "//@structs array(struct node, data: next, size: value, next: next)",
            "next",
        ),
        (
            "naming struct missing, which linked_list.wasm doesn't have",
            LINKED_LIST,
            LIST_C,
            "//@structs array(struct missing, data: next, size: value)",
            "missing",
        ),
        (
            "naming items, a field struct node doesn't have",
            LINKED_LIST,
            LIST_C,
            "//@structs array(struct node, data: items, size: value)",
            "items",
        ),
        (
            "naming Missing, a typedef list_typedef.wasm doesn't have",
            LIST_TYPEDEF,
            LIST_TYPEDEF_C,
            "//@structs array(Missing, data: link, size: item)",
            "Missing",
        ),
    ];
    for (what, wasm, program, bad, name) in rows {
        check(
            &format!("array {what}, on line 1: {bad}"),
            wasm,
            &annotated(&[bad], program),
            1,
            &[name],
        );
    }
}

#[test]
fn unnamed_struct_and_unused_typedef_in_array_are_errors() {
    let unnamed = annotated(
        &[
            "// unnamed structs",
            "//@structs array(Node, data: next, size: value)",
        ],
        UNNAMED_STRUCTS_C,
    );
    check(
        "fixtures/unnamed_structs.c, array naming Node (typedef of unnamed struct), on line 2",
        UNNAMED_STRUCTS,
        &unnamed,
        2,
        &["name"],
    );

    let unused = annotated(
        &["//@structs array(Node, data: next, size: value)"],
        UNUSED_TYPEDEFS_C,
    );
    check(
        "fixtures/unused_typedefs.c, array naming Node (unused typedef), on line 1",
        UNUSED_TYPEDEFS,
        &unused,
        1,
        &["Node", "struct", "name"],
    );
}

#[test]
fn array_can_only_be_annotated_once() {
    check(
        "a second array annotation, on line 3",
        LINKED_LIST,
        &third_line(ARRAY),
        3,
        &["array"],
    );
}

#[test]
fn an_op_can_have_at_most_one_data_one_size_and_one_root() {
    check(
        "an op with two data arguments, on line 3",
        LINKED_LIST,
        &third_line(r#"//@structs op(move, "Move", a: data, b: data, n: size)"#),
        3,
        &["data"],
    );
    check(
        "an op with two size arguments, on line 3",
        LINKED_LIST,
        &third_line(r#"//@structs op(move, "Move", a: data, n: size, m: size)"#),
        3,
        &["size"],
    );
    check(
        "an op with two root arguments alongside data, on line 3",
        LINKED_LIST,
        &third_line(r#"//@structs op(move, "Move", a: root, arr: data, b: root)"#),
        3,
        &["root"],
    );
}

#[test]
fn unsupported_op_argument_type_mentions_int_root_data_and_size() {
    for (what, bad, type_name) in [
        (
            "a float argument",
            r#"//@structs op(move, "Move", arr: data, rate: float)"#,
            "float",
        ),
        (
            "an int * argument",
            r#"//@structs op(move, "Move", arr: int *, n: size)"#,
            "int *",
        ),
    ] {
        check(
            &format!("an op with {what}, on line 3: {bad}"),
            LINKED_LIST,
            &third_line(bad),
            3,
            &[type_name, "int", "root", "data", "size"],
        );
    }
}

#[test]
fn an_op_using_data_or_size_without_an_array_annotation_names_the_ops_line() {
    let cases = [
        (
            "op using data without array, on line 2",
            annotated(
                &[
                    "//@structs start(create_new_list)",
                    r#"//@structs op(size, "Sort", arr: data)"#,
                ],
                LIST_C,
            ),
            2,
        ),
        (
            "op using size without array, on line 3",
            annotated(
                &[
                    "//@structs start(create_new_list)",
                    r#"//@structs op(prepend, "Append", value: int, list: root)"#,
                    r#"//@structs op(size, "Len", n: size)"#,
                ],
                LIST_C,
            ),
            3,
        ),
        (
            "op using both data and size without array, on line 2",
            annotated(
                &[
                    "//@structs start(create_new_list)",
                    r#"//@structs op(size, "Sort", arr: data, n: size)"#,
                ],
                LIST_C,
            ),
            2,
        ),
    ];
    for (what, source, line) in cases {
        check(what, LINKED_LIST, &source, line, &["array"]);
    }
}
