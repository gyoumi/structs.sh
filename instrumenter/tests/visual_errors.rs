//! An annotation that can't be used makes `instrument(wasm, source)` fail
//! with an error that starts `line N: `, N being the annotation's 1-based
//! source line. See "structs.visual custom section (step 1b)" in
//! docs/structs-compiler.md.

mod common;

use common::{ANNOTATED_BST_C, BST, BST_C, TREE, TREE_TYPEDEF, TREE_TYPEDEF_C, annotated};
use structs_instrumenter::instrument;

/// bst.c with tree and root on lines 1 and 2 and `bad` on line 3.
fn third_line(bad: &str) -> String {
    annotated(&[TREE, "//@structs root(tree)", bad], BST_C)
}

/// `bad` alone on line 1 of bst.c.
fn first_line(bad: &str) -> String {
    annotated(&[bad], BST_C)
}

/// `instrument(wasm, source)` should fail with an error starting `line {line}: `
/// that contains `names`, if given.
fn check(what: &str, wasm: &[u8], source: &str, line: usize, names: Option<&str>) {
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
    if let Some(names) = names {
        assert!(
            error.contains(names),
            "{what}: the error should name {names:?}; got {error:?}"
        );
    }
}

#[test]
fn bad_syntax_is_an_error() {
    let rows = [
        (
            "an unknown annotation",
            "//@structs graph(struct node)",
            Some("graph"),
        ),
        ("no parentheses", "//@structs op insert", None),
        (
            "no closing parenthesis",
            r#"//@structs op(insert, "Insert""#,
            None,
        ),
        (
            "text after the closing parenthesis",
            r#"//@structs op(insert, "Insert") extra"#,
            None,
        ),
        ("an unquoted label", "//@structs op(insert, Insert)", None),
        (
            "no comma after the function",
            r#"//@structs op(insert "Insert")"#,
            None,
        ),
        (
            "an argument with no type",
            r#"//@structs op(insert, "Insert", value)"#,
            None,
        ),
    ];
    for (what, bad, names) in rows {
        check(
            &format!("{what}, on line 3: {bad}"),
            BST,
            &third_line(bad),
            3,
            names,
        );
    }
    check(
        "root naming nothing, on line 2",
        BST,
        &annotated(&[TREE, "//@structs root()"], BST_C),
        2,
        None,
    );
    let unknown = instrument(BST, &third_line("//@structs graph(struct node)")).unwrap_err();
    for kind in ["tree", "list", "array", "root", "start", "op"] {
        assert!(
            unknown.contains(kind),
            "an unknown annotation `//@structs graph(struct node)` on line 3: error should list supported kind {kind:?}; got {unknown:?}"
        );
    }
}

#[test]
fn a_tree_needs_each_part_once_and_known_names() {
    // (what, wasm, program, annotation, what the error names)
    type Row<'a> = (&'a str, &'a [u8], &'a str, &'a str, Option<&'a str>);
    let rows: [Row; 7] = [
        (
            "missing its right part",
            BST,
            BST_C,
            "//@structs tree(struct node, value: value, left: left)",
            Some("right"),
        ),
        (
            "with its left part twice",
            BST,
            BST_C,
            "//@structs tree(struct node, value: value, left: left, right: right, left: left)",
            Some("left"),
        ),
        (
            "with an unknown part, parent",
            BST,
            BST_C,
            "//@structs tree(struct node, value: value, left: left, right: right, parent: left)",
            Some("parent"),
        ),
        (
            "naming struct tnode, which bst.wasm doesn't have",
            BST,
            BST_C,
            "//@structs tree(struct tnode, value: value, left: left, right: right)",
            Some("tnode"),
        ),
        (
            "naming Node, a typedef bst.wasm doesn't have",
            BST,
            BST_C,
            "//@structs tree(Node, value: value, left: left, right: right)",
            Some("Node"),
        ),
        (
            "naming key, a field bst.wasm's struct node doesn't have",
            BST,
            BST_C,
            "//@structs tree(struct node, value: key, left: left, right: right)",
            Some("key"),
        ),
        (
            "naming value, a field tree_typedef.wasm's struct tnode doesn't have",
            TREE_TYPEDEF,
            TREE_TYPEDEF_C,
            "//@structs tree(Tree, value: value, left: lo, right: hi)",
            Some("value"),
        ),
    ];
    for (what, wasm, program, bad, names) in rows {
        check(
            &format!("tree {what}, on line 1: {bad}"),
            wasm,
            &annotated(&[bad], program),
            1,
            names,
        );
    }
}

#[test]
fn an_op_needs_int_arguments_and_a_function_the_source_defines() {
    let rows = [
        (
            "a float argument",
            r#"//@structs op(insert, "Insert", value: float)"#,
            "float",
        ),
        (
            "a char * argument",
            r#"//@structs op(insert, "Insert", value: char *)"#,
            "char",
        ),
        (
            "a function the source doesn't have",
            r#"//@structs op(remove, "Delete")"#,
            "remove",
        ),
        (
            "ins, a prefix of insert",
            r#"//@structs op(ins, "Ins")"#,
            "ins",
        ),
        (
            "malloc, which bst.c calls but doesn't define",
            r#"//@structs op(malloc, "Malloc")"#,
            "malloc",
        ),
    ];
    for (what, bad, names) in rows {
        check(
            &format!("an op for {what}, on line 3: {bad}"),
            BST,
            &third_line(bad),
            3,
            Some(names),
        );
    }
    let bad = r#"//@structs op(helper, "Help")"#;
    check(
        "an op for helper, which the source only declares (a prototype at the end), on line 3",
        BST,
        &format!("{}int helper(struct node *root);\n", third_line(bad)),
        3,
        Some("helper"),
    );
}

#[test]
fn tree_root_and_each_function_can_be_annotated_once() {
    check(
        "a second tree, on line 3",
        BST,
        &third_line(TREE),
        3,
        Some("tree"),
    );
    check(
        "a second root, on line 3",
        BST,
        &third_line("//@structs root(other)"),
        3,
        Some("root"),
    );
    let ops = [
        r#"//@structs op(insert, "Insert", value: int)"#,
        "//@structs root(tree)",
        r#"//@structs op(insert, "Add")"#,
    ];
    check(
        "a second op for insert, on line 3",
        BST,
        &annotated(&ops, BST_C),
        3,
        Some("insert"),
    );
}

#[test]
fn an_annotation_sharing_its_line_with_code_is_an_error() {
    check(
        "`int done = 1; //@structs root(tree)` on bst.c's line 30, in main",
        BST,
        &BST_C.replace(
            "    int done = 1;",
            "    int done = 1; //@structs root(tree)",
        ),
        30,
        None,
    );
    check(
        "`struct node *root; //@structs root(root)` at file scope, on line 1",
        BST,
        &first_line("struct node *root; //@structs root(root)"),
        1,
        None,
    );
    check(
        "a block comment that ends on line 2, before `//@structs root(tree)`",
        BST,
        &first_line("/* a note\n*/ //@structs root(tree)"),
        2,
        None,
    );
    check(
        "a string continued with a backslash that ends on line 2, before `//@structs root(tree)`",
        BST,
        &first_line("const char *s = \"a\\\nb\" //@structs root(tree)\n;"),
        2,
        None,
    );
}

#[test]
fn line_numbers_count_past_block_comments_strings_and_crlf() {
    let mut lines: Vec<&str> = ANNOTATED_BST_C.lines().collect();
    lines.insert(62, r#"//@structs op(remove, "Delete")"#);
    let source = lines.join("\n");
    let what = "op(remove) inserted as line 63 of tests/fixtures/annotated_bst.c, after its multi-line block comment and search's strings and braces";
    check(what, BST, &source, 63, Some("remove"));
    check(
        &format!("{what}, with CRLF line endings"),
        BST,
        &source.replace('\n', "\r\n"),
        63,
        Some("remove"),
    );
}

#[test]
fn a_name_starts_with_a_letter_or_underscore() {
    check(
        "root naming 1tree, which starts with a digit, on line 2",
        BST,
        &annotated(&[TREE, "//@structs root(1tree)"], BST_C),
        2,
        None,
    );
    check(
        "an op argument named 2value, which starts with a digit, on line 3",
        BST,
        &third_line(r#"//@structs op(insert, "Insert", 2value: int)"#),
        3,
        None,
    );
    let underscores = annotated(
        &[
            TREE,
            "//@structs root(_tree)",
            r#"//@structs op(insert, "Insert", _value: int)"#,
        ],
        BST_C,
    );
    assert!(
        instrument(BST, &underscores).is_ok(),
        "root(_tree) and an op argument named _value, each starting with an underscore, should be accepted; got {:?}",
        instrument(BST, &underscores).err()
    );
}
