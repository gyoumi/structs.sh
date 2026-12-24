//! A `tree` or `list` struct needs a name the debug info has, and only spaces
//! and tabs separate an annotation's words. See "`linked_list.c`, and a
//! session with a list (step 5b)" in docs/structs-compiler.md ("For a `tree`
//! too").

mod common;

use common::{
    LINKED_LIST, LIST, LIST_C, UNNAMED_STRUCTS, UNNAMED_STRUCTS_C, UNUSED_TYPEDEFS,
    UNUSED_TYPEDEFS_C, annotated, custom_sections,
};
use serde_json::{Value, json};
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
            "{what}: the error should contain {name:?}; got {error:?}"
        );
    }
}

fn section_of(wasm: &[u8], source: &str, what: &str) -> Value {
    let output = instrument(wasm, source)
        .unwrap_or_else(|error| panic!("{what}: instrument() should succeed, but failed: {error}"));
    let sections = custom_sections(&output, "structs.visual");
    assert_eq!(
        sections.len(),
        1,
        "{what}: there should be one structs.visual section"
    );
    serde_json::from_str(&sections[0]).unwrap()
}

#[test]
fn a_struct_without_a_name_is_an_error_saying_it_needs_one() {
    for (what, bad) in [
        (
            "list naming Node, a typedef of `struct { int value; void *next; }`",
            "//@structs list(Node, value: value, next: next)",
        ),
        (
            "tree naming Leaf, a typedef of `struct { int value; void *left, *right; }`",
            "//@structs tree(Leaf, value: value, left: left, right: right)",
        ),
    ] {
        let source = annotated(&["// unnamed structs", bad], UNNAMED_STRUCTS_C);
        check(
            &format!(
                "fixtures/unnamed_structs.c, {what}, on line 2; the error says the struct needs a name"
            ),
            UNNAMED_STRUCTS,
            &source,
            2,
            &["name"],
        );
    }
}

#[test]
fn a_typedef_clang_left_out_is_an_error_saying_to_name_the_struct() {
    for (what, bad, typedef) in [
        (
            "list naming Node, used only in sizeof(Node)",
            "//@structs list(Node, value: value, next: next)",
            "Node",
        ),
        (
            "tree naming Tree, used only in sizeof(Tree)",
            "//@structs tree(Tree, value: value, left: left, right: right)",
            "Tree",
        ),
    ] {
        check(
            &format!(
                "fixtures/unused_typedefs.c, {what}, on line 1; the error names {typedef} and says to name the struct instead"
            ),
            UNUSED_TYPEDEFS,
            &annotated(&[bad], UNUSED_TYPEDEFS_C),
            1,
            &[typedef, "struct", "name"],
        );
    }
}

#[test]
fn the_same_program_works_naming_the_structs() {
    let source = annotated(
        &[
            "//@structs list(struct node, value: value, next: next)",
            "//@structs tree(struct tnode, value: value, left: left, right: right)",
        ],
        UNUSED_TYPEDEFS_C,
    );
    let what = "fixtures/unused_typedefs.c with list(struct node) and tree(struct tnode)";
    let section = section_of(UNUSED_TYPEDEFS, &source, what);
    assert_eq!(
        (&section["list"], &section["tree"]),
        (
            &json!({ "struct": "struct node", "value": "value", "next": "next" }),
            &json!({ "struct": "struct tnode", "value": "value", "left": "left", "right": "right" }),
        ),
        "{what}: list and tree"
    );
}

#[test]
fn a_space_other_than_a_space_or_tab_is_an_error_giving_its_code() {
    let rows = [
        (
            "a no-break space after `(` in start",
            "//@structs start(\u{a0}create_new_list)",
            "U+00A0",
        ),
        (
            "a no-break space after `(` in op",
            "//@structs op(\u{a0}prepend, \"Prepend\", value: int, list: root)",
            "U+00A0",
        ),
        (
            "a no-break space between `//@structs ` and start",
            "//@structs \u{a0}start(create_new_list)",
            "U+00A0",
        ),
        (
            "a form feed after `(` in start",
            "//@structs start(\u{c}create_new_list)",
            "U+000C",
        ),
    ];
    for (what, bad, code) in rows {
        check(
            &format!("LIST_C with {what}, on line 2: {bad:?}"),
            LINKED_LIST,
            &annotated(&[LIST, bad], LIST_C),
            2,
            &[code],
        );
    }
}

#[test]
fn tabs_still_separate_words() {
    let source = annotated(
        &[
            "//@structs\tlist(\tstruct node,\tvalue:\tvalue,\tnext:\tnext\t)",
            "//@structs\tstart(\tcreate_new_list\t)",
            "\t//@structs\top(\tprepend,\t\"Prepend\",\tvalue:\tint,\tlist:\troot\t)",
        ],
        LIST_C,
    );
    let what = "LIST_C with list, start and op(prepend) separated by tabs on lines 1-3";
    let section = section_of(LINKED_LIST, &source, what);
    assert_eq!(
        (
            &section["list"],
            &section["start"],
            &section["operations"][0]["function"],
            &section["operations"][0]["arguments"],
            &section["operations"][0]["rootAt"],
        ),
        (
            &json!({ "struct": "struct node", "value": "value", "next": "next" }),
            &json!("create_new_list"),
            &json!("prepend"),
            &json!([{ "name": "value", "type": "int" }]),
            &json!(1),
        ),
        "{what}: list, start, and op(prepend)'s function, arguments and rootAt"
    );
}
