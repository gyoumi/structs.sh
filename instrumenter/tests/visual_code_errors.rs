//! A `code` annotation that can't be used makes `instrument(wasm, source)`
//! fail with an error that starts `line N: `, N being that annotation's line.
//! See "Merge and Quick in `sorting.c`, and `//@structs code` (step 8b)" in
//! docs/structs-compiler.md. Also what an `array` without its struct says.

mod common;

use common::{BST, BST_C, LINKED_LIST, LIST, LIST_C, TREE, annotated};
use structs_instrumenter::instrument;

const ARRAY: &str = "//@structs array(struct node, data: next, size: value)";
const SORT: &str = r#"//@structs op(size, "Sort", arr: data, n: size)"#;

fn error_of(what: &str, wasm: &[u8], source: &str, line: usize) -> String {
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
    error
}

/// `instrument(wasm, source)` should fail with an error starting `line {line}: `
/// that contains each of `names`.
fn check(what: &str, wasm: &[u8], source: &str, line: usize, names: &[&str]) {
    let error = error_of(what, wasm, source, line);
    for name in names {
        assert!(
            error.contains(name),
            "{what}: the error should name {name:?}; got {error:?}"
        );
    }
}

/// `bad` on line 3 after its op, then on line 2 before it, each time with the
/// error on its own line.
fn check_before_and_after_op(what: &str, bad: &str, names: &[&str]) {
    for (place, annotations, line) in [
        ("after its op", [ARRAY, SORT, bad], 3),
        ("before its op", [ARRAY, bad, SORT], 2),
    ] {
        check(
            &format!("code {what}, on line {line}, {place}: {bad}"),
            LINKED_LIST,
            &annotated(&annotations, LIST_C),
            line,
            names,
        );
    }
}

#[test]
fn code_needs_a_function_after_the_operation() {
    check_before_and_after_op("with no function", "//@structs code(size)", &["size"]);
    check_before_and_after_op(
        "with a comma and no function",
        "//@structs code(size, )",
        &["function"],
    );
    check_before_and_after_op(
        "with a comma after its last function",
        "//@structs code(size, move, )",
        &["function"],
    );
    check_before_and_after_op("with nothing", "//@structs code()", &["operation"]);
}

#[test]
fn code_can_only_name_functions_the_source_defines() {
    check_before_and_after_op(
        "naming partition, which isn't in the source",
        "//@structs code(size, partition)",
        &["partition"],
    );
    check_before_and_after_op(
        "naming partition after a function the source defines",
        "//@structs code(size, move, partition)",
        &["partition"],
    );
    check_before_and_after_op(
        "naming malloc, which the source only calls",
        "//@structs code(size, malloc)",
        &["malloc"],
    );

    let bad = "//@structs code(size, declared)";
    check(
        &format!("code naming declared, which only has a prototype, on line 3: {bad}"),
        LINKED_LIST,
        &annotated(&[ARRAY, SORT, bad, "int declared(int a[], int n);"], LIST_C),
        3,
        &["declared"],
    );
}

#[test]
fn code_can_only_name_a_function_once() {
    check_before_and_after_op(
        "naming move twice in a row",
        "//@structs code(size, move, move)",
        &["move"],
    );
    check_before_and_after_op(
        "naming move twice with search between",
        "//@structs code(size, move, search, move)",
        &["move"],
    );
}

#[test]
fn an_operation_can_only_have_one_code() {
    for (what, annotations, line) in [
        (
            "a second code(size, ...) on line 4, after its op",
            [
                ARRAY,
                SORT,
                "//@structs code(size, move)",
                "//@structs code(size, search)",
            ],
            4,
        ),
        (
            "a second code(size, ...) on line 3, before its op",
            [
                ARRAY,
                "//@structs code(size, move)",
                "//@structs code(size, search)",
                SORT,
            ],
            3,
        ),
        (
            "a second code(size, move) on line 4, the same as the first",
            [
                ARRAY,
                "//@structs code(size, move)",
                SORT,
                "//@structs code(size, move)",
            ],
            4,
        ),
    ] {
        check(
            what,
            LINKED_LIST,
            &annotated(&annotations, LIST_C),
            line,
            &["size"],
        );
    }
}

#[test]
fn code_needs_an_op_for_its_operation() {
    let bad = "//@structs code(search, move)";
    check(
        &format!("code for search, which the source defines but has no op for, on line 3: {bad}"),
        LINKED_LIST,
        &annotated(&[ARRAY, SORT, bad], LIST_C),
        3,
        &["search"],
    );
    let bad = "//@structs code(sort, move)";
    check(
        &format!("code for sort, which the source doesn't have, on line 1: {bad}"),
        LINKED_LIST,
        &annotated(&[bad, ARRAY, SORT], LIST_C),
        1,
        &["sort"],
    );
}

#[test]
fn code_needs_an_array_annotation_in_the_file() {
    let op = r#"//@structs op(search, "Search", value: int, list: root)"#;
    let code = "//@structs code(search, move)";
    let with_array = annotated(&[LIST, op, code, ARRAY], LIST_C);
    assert!(
        instrument(LINKED_LIST, &with_array).is_ok(),
        "code in a file with a list and an array: instrument() should succeed, so only the missing array is wrong below"
    );
    check(
        "code in a file with a list and no array, on line 3",
        LINKED_LIST,
        &annotated(&[LIST, op, code], LIST_C),
        3,
        &["array"],
    );
    check(
        "code in a file with an op and no structure, on line 1",
        LINKED_LIST,
        &annotated(&[code, op], LIST_C),
        1,
        &["array"],
    );
    check(
        "code in a file with a tree and no array, on line 3",
        BST,
        &annotated(
            &[
                TREE,
                r#"//@structs op(insert, "Insert", value: int)"#,
                "//@structs code(insert, main)",
            ],
            BST_C,
        ),
        3,
        &["array"],
    );
}

#[test]
fn an_annotation_missing_its_struct_says_which_struct_it_needs() {
    for (kind, wasm, program) in [("tree", BST, BST_C), ("list", LINKED_LIST, LIST_C)] {
        let bad = format!("//@structs {kind}()");
        check(
            &format!("{bad}, on line 1"),
            wasm,
            &annotated(&[&bad], program),
            1,
            &["the node's struct, such as `struct node`"],
        );
    }

    let what = "//@structs array(), on line 1";
    let error = error_of(
        what,
        LINKED_LIST,
        &annotated(&["//@structs array()"], LIST_C),
        1,
    );
    assert!(
        error.contains("the array's struct") && !error.contains("node"),
        "{what}: the error should ask for the array's struct and not mention a node; got {error:?}"
    );
}

#[test]
fn the_error_is_for_the_first_line_that_needs_something_the_file_lacks() {
    let code = "//@structs code(size, move)";
    for (what, annotations, names) in [
        (
            "code then its op with `data` and `size`, with no array",
            vec![code, SORT],
            ["array", "code"],
        ),
        (
            "an op with `data` and `size` then its code, with no array",
            vec![SORT, code],
            ["array", "data"],
        ),
        (
            "code for an operation with no op, then an op with `data`, with no array",
            vec!["//@structs code(search, move)", SORT],
            ["array", "search"],
        ),
    ] {
        check(
            &format!("{what}: on line 1"),
            LINKED_LIST,
            &annotated(&annotations, LIST_C),
            1,
            &names,
        );
    }
}
