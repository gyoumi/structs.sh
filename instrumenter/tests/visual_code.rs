//! The `code` annotation, which names the functions shown for an operation
//! instead of its own, and what it makes of the operation's `code` and
//! `lines` in the `structs.visual` section `instrument(wasm, source)` adds.
//! See "Merge and Quick in `sorting.c`, and `//@structs code` (step 8b)" in
//! docs/structs-compiler.md. Its errors are in visual_code_errors.rs.

mod common;

use common::{LINKED_LIST, LIST, LIST_C, annotated, custom_sections};
use serde_json::{Value, json};
use structs_instrumenter::instrument;

const ARRAY: &str = "//@structs array(struct node, data: next, size: value)";
const START: &str = "//@structs start(create_new_list)";
const APPEND: &str = r#"//@structs op(prepend, "Append", value: int, array: root)"#;
const SORT: &str = r#"//@structs op(size, "Sort", arr: data, n: size)"#;

/// Functions as people write them: comments between them, blank lines inside,
/// a type on its own line, `static`, and braces in strings and comments.
/// `split` is declared before it's used and defined after.
const HELPERS_C: &str = r#"
int split(int a[], int lo, int hi);

// Sorts a[lo] to a[hi].
static void sort_range(int a[], int lo, int hi)
{
    if (hi <= lo) return; // } not the end

    int i = split(a, lo, hi);
    sort_range(a, lo, i - 1);
}

/* Not shown. { */
static const char *brace(void) { return "}"; }

int
split(int a[], int lo, int hi) {
    /* } */
    char open = '{';

    return open ? lo : hi;
}
"#;

const SORT_RANGE: &str = "static void sort_range(int a[], int lo, int hi)
{
    if (hi <= lo) return; // } not the end

    int i = split(a, lo, hi);
    sort_range(a, lo, i - 1);
}";
const SPLIT: &str = "int
split(int a[], int lo, int hi) {
    /* } */
    char open = '{';

    return open ? lo : hi;
}";
const BRACE: &str = r#"static const char *brace(void) { return "}"; }"#;
const SIZE: &str = "int size(struct list *list) {
    return 0;
}";

/// `annotations`, then LIST_C, then HELPERS_C.
fn program(annotations: &[&str]) -> String {
    format!("{}{HELPERS_C}", annotated(annotations, LIST_C))
}

fn section_of(source: &str, what: &str) -> Value {
    let output = instrument(LINKED_LIST, source)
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

/// The 1-based source lines `text` is on. It has to be in `source` once.
fn lines_of(source: &str, text: &str) -> Vec<usize> {
    let at: Vec<usize> = source.match_indices(text).map(|(at, _)| at).collect();
    assert_eq!(
        at.len(),
        1,
        "test setup: {text:?} should be in the source once"
    );
    let first = source[..at[0]].matches('\n').count() + 1;
    (first..first + text.lines().count()).collect()
}

/// The `code` and `lines` of an operation that shows `functions`.
fn shown(source: &str, functions: &[&str]) -> (Value, Value) {
    let lines: Vec<usize> = functions
        .iter()
        .flat_map(|text| lines_of(source, text))
        .collect();
    (json!(functions.join("\n")), json!(lines))
}

fn check_shown(what: &str, section: &Value, index: usize, expected: (Value, Value)) {
    let operation = &section["operations"][index];
    assert_eq!(
        operation["code"], expected.0,
        "{what}: `code` should be the named functions' definitions in the order given, with one line break between them"
    );
    assert_eq!(
        operation["lines"], expected.1,
        "{what}: `lines` should be the source line of each line of `code`"
    );
}

#[test]
fn code_shows_the_named_functions_in_the_order_given() {
    let rows: [(&str, &str, &[&str]); 6] = [
        (
            "one function",
            "//@structs code(size, sort_range)",
            &[SORT_RANGE],
        ),
        (
            "two functions in the order they're defined",
            "//@structs code(size, sort_range, split)",
            &[SORT_RANGE, SPLIT],
        ),
        (
            "two functions in the other order, so `lines` goes back up",
            "//@structs code(size, split, sort_range)",
            &[SPLIT, SORT_RANGE],
        ),
        (
            "three functions, one of them on one line",
            "//@structs code(size, split, brace, sort_range)",
            &[SPLIT, BRACE, SORT_RANGE],
        ),
        (
            "the operation's own function after a helper",
            "//@structs code(size, sort_range, size)",
            &[SORT_RANGE, SIZE],
        ),
        (
            "other spacing",
            "  //@structs\tcode ( size ,sort_range,   split )  ",
            &[SORT_RANGE, SPLIT],
        ),
    ];
    for (what, code, functions) in rows {
        let source = program(&[ARRAY, SORT, code]);
        let what = format!("{what}: {code}");
        check_shown(
            &what,
            &section_of(&source, &what),
            0,
            shown(&source, functions),
        );
    }
}

#[test]
fn code_and_its_op_can_be_in_any_order() {
    let code = "//@structs code(size, sort_range, split)";
    let orders: [(&str, Vec<&str>); 4] = [
        ("array, op, code", vec![ARRAY, SORT, code]),
        ("array, code, op", vec![ARRAY, code, SORT]),
        ("code, op, array", vec![code, SORT, ARRAY]),
        ("op, code, array", vec![SORT, code, ARRAY]),
    ];
    for (what, annotations) in orders {
        let source = program(&annotations);
        let what = format!("annotations in the order {what}");
        check_shown(
            &what,
            &section_of(&source, &what),
            0,
            shown(&source, &[SORT_RANGE, SPLIT]),
        );
    }

    let after_functions = format!("{}{code}\n", program(&[ARRAY, SORT]));
    let what = "code on the last line, after every function it names";
    check_shown(
        what,
        &section_of(&after_functions, what),
        0,
        shown(&after_functions, &[SORT_RANGE, SPLIT]),
    );
}

#[test]
fn code_changes_nothing_else_in_the_section() {
    let with = |last: &str| program(&[ARRAY, LIST, START, APPEND, SORT, last]);
    // A comment in its place keeps every other line where it was.
    let what = "array, list, start, op(prepend) and op(size), without a code annotation";
    let mut expected = section_of(&with("// nothing"), what);
    let source = with("//@structs code(size, sort_range, split)");
    let (code, lines) = shown(&source, &[SORT_RANGE, SPLIT]);
    expected["operations"][1]["code"] = code;
    expected["operations"][1]["lines"] = lines;

    let what = "the same program with code(size, sort_range, split)";
    assert_eq!(
        section_of(&source, what),
        expected,
        "{what}: only op(size)'s `code` and `lines` should differ from the program without it"
    );
}

#[test]
fn each_op_has_its_own_code_and_two_can_show_the_same_function() {
    let source = program(&[
        ARRAY,
        "//@structs code(prepend, split)",
        SORT,
        APPEND,
        "//@structs code(size, sort_range, split)",
    ]);
    let what = "code(prepend, split) and code(size, sort_range, split)";
    let section = section_of(&source, what);
    assert_eq!(
        (
            &section["operations"][0]["function"],
            &section["operations"][1]["function"]
        ),
        (&json!("size"), &json!("prepend")),
        "{what}: operations should stay in the order of their `op` annotations"
    );
    check_shown(
        &format!("{what}, op(size)"),
        &section,
        0,
        shown(&source, &[SORT_RANGE, SPLIT]),
    );
    check_shown(
        &format!("{what}, op(prepend)"),
        &section,
        1,
        shown(&source, &[SPLIT]),
    );
}

#[test]
fn a_crlf_source_shows_the_same_code() {
    let source = program(&[ARRAY, SORT, "//@structs code(size, split, sort_range)"]);
    let what = "code(size, split, sort_range) with CRLF line ends";
    assert_eq!(
        section_of(&source.replace('\n', "\r\n"), what),
        section_of(&source, "code(size, split, sort_range) with LF line ends"),
        "{what}: the section should be the one the LF source gives"
    );
}
