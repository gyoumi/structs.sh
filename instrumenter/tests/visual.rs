//! `instrument(wasm, source)` reads the source's `//@structs` annotations and
//! adds a `structs.visual` section, a JSON object, to the wasm it returns.
//! See "structs.visual custom section (step 1b)" in docs/structs-compiler.md.
//! The errors are in visual_errors.rs.

mod common;

use common::{
    ANNOTATED_BST_C, BST, BST_C, TREE, TREE_TYPEDEF, TREE_TYPEDEF_C, annotated, custom_sections,
};
use serde_json::{Value, json};
use structs_instrumenter::instrument;

/// The `structs.visual` section `instrument(wasm, source)` adds, if any.
fn visual_section(wasm: &[u8], source: &str, what: &str) -> Option<Value> {
    let output = instrument(wasm, source)
        .unwrap_or_else(|error| panic!("{what}: instrument() should succeed, but failed: {error}"));
    let sections = custom_sections(&output, "structs.visual");
    assert!(
        sections.len() <= 1,
        "{what}: there should be at most one structs.visual section; got {}",
        sections.len()
    );
    sections.first().map(|text| {
        serde_json::from_str(text).unwrap_or_else(|error| {
            panic!("{what}: structs.visual should be JSON, but: {error}; it was {text}")
        })
    })
}

fn section_of(wasm: &[u8], source: &str, what: &str) -> Value {
    visual_section(wasm, source, what)
        .unwrap_or_else(|| panic!("{what}: should get a structs.visual section, but got none"))
}

/// Lines `from..=to` of `source` (1-based) without the lines in `skipping`:
/// the `code` and `lines` an operation on that function should have.
fn function_text(source: &str, from: usize, to: usize, skipping: &[usize]) -> (String, Vec<usize>) {
    let all: Vec<&str> = source.lines().collect();
    let numbers: Vec<usize> = (from..=to).filter(|n| !skipping.contains(n)).collect();
    let code = numbers
        .iter()
        .map(|&n| all[n - 1])
        .collect::<Vec<_>>()
        .join("\n");
    (code, numbers)
}

#[test]
fn an_annotated_bst_gets_the_section_the_spec_shows() {
    let annotations = [
        TREE,
        "//@structs root(tree)",
        r#"//@structs op(insert, "Insert", value: int)"#,
    ];
    let source = annotated(&annotations, BST_C);
    // bst.c's insert is its lines 9 to 23, here 12 to 26.
    let (code, lines) = function_text(&source, 12, 26, &[]);
    assert!(
        code.starts_with("struct node *insert(struct node *root, int value) {")
            && code.ends_with("\n}"),
        "test setup: lines 12-26 should be insert's definition; got {code}"
    );

    let section = section_of(
        BST,
        &source,
        "bst.c with tree, root and op(insert) on lines 1-3",
    );

    assert_eq!(
        section,
        json!({
            "tree": { "struct": "struct node", "value": "value", "left": "left", "right": "right" },
            "root": "tree",
            "list": null,
            "array": null,
            "start": null,
            "operations": [{
                "function": "insert",
                "label": "Insert",
                "arguments": [{ "name": "value", "type": "int" }],
                "params": ["root", "int"],
                "rootAt": 0,
                "code": code,
                "lines": lines,
            }],
        }),
        "bst.c with tree, root and op(insert) on lines 1-3: structs.visual"
    );
}

#[test]
fn the_section_leaves_structs_debug_as_it_was() {
    let source = annotated(&[TREE, "//@structs root(tree)"], BST_C);
    let with = custom_sections(&instrument(BST, &source).unwrap(), "structs.debug");
    let plain = source.replace("@structs", "@nothing");
    let without = custom_sections(&instrument(BST, &plain).unwrap(), "structs.debug");
    assert_eq!(
        with, without,
        "bst.wasm: structs.debug with an annotated source should be the same as with @nothing in place of @structs"
    );
}

#[test]
fn a_source_without_annotations_gets_no_section() {
    let near_misses = [
        ("an empty source", String::new()),
        ("bst.c as it is", BST_C.to_string()),
        (
            "`// @structs root(tree)`, with a space after //",
            annotated(&["// @structs root(tree)"], BST_C),
        ),
        (
            "`//@structsroot(tree)`, with no space after @structs",
            annotated(&["//@structsroot(tree)"], BST_C),
        ),
        (
            "`// see //@structs root(tree)`, a comment that doesn't start with it",
            annotated(&["// see //@structs root(tree)"], BST_C),
        ),
        (
            "`//@structs root(tree)` on its own line inside a block comment",
            annotated(&["/*", "//@structs root(tree)", "*/"], BST_C),
        ),
        (
            "`//@structs root(tree)` inside a string",
            annotated(&[r#"const char *note = "//@structs root(tree)";"#], BST_C),
        ),
    ];
    for (what, source) in near_misses {
        let what = format!("bst.wasm with {what}");
        assert_eq!(
            visual_section(BST, &source, &what),
            None,
            "{what}: has no annotations, so should get no structs.visual section"
        );
        assert!(
            instrument(BST, &source).unwrap()
                == instrument(BST, &source.replace("@structs", "@nothing")).unwrap(),
            "{what}: has no annotations, so should come out byte for byte as with @nothing in place of @structs"
        );
    }
}

#[test]
fn a_program_without_debug_info_gets_no_section() {
    let mut module = walrus::Module::default();
    let mut start = walrus::FunctionBuilder::new(&mut module.types, &[], &[]);
    start.func_body().i32_const(0).drop();
    let start = start.finish(vec![], &mut module.funcs);
    module.exports.add("_start", start);
    let wasm = module.emit_wasm();
    let source = annotated(&[TREE, "//@structs root(tree)"], BST_C);

    let output = instrument(&wasm, &source).unwrap_or_else(|error| {
        panic!("a module with no debug info, annotated bst.c: instrument() failed: {error}")
    });
    assert!(
        output == instrument(&wasm, "").unwrap(),
        "a module with no debug info, annotated bst.c: should come out byte for byte as with an empty source"
    );
}

/// An operation in fixtures/annotated_bst.c, and the lines of its definition.
struct Operation {
    function: &'static str,
    label: &'static str,
    arguments: &'static [&'static str],
    from: usize,
    to: usize,
    skipping: &'static [usize],
}

const ANNOTATED_BST_OPERATIONS: [Operation; 4] = [
    // Annotated before insert_all and reinsert, which call it, and after its
    // prototype; defined after search and zero.
    Operation {
        function: "insert",
        label: "Insert",
        arguments: &["value"],
        from: 65,
        to: 79,
        skipping: &[],
    },
    // Its return type is on line 43, the line above its name; `//@structs
    // root(tree)` is line 47, inside it. The comments above it aren't part of it.
    Operation {
        function: "search",
        label: "Search",
        arguments: &["value"],
        from: 43,
        to: 61,
        skipping: &[47],
    },
    // Its brace is on the line after its name; size_hint calls it first.
    Operation {
        function: "count",
        label: "Count",
        arguments: &[],
        from: 81,
        to: 87,
        skipping: &[],
    },
    // All on one line.
    Operation {
        function: "zero",
        label: "Zero",
        arguments: &[],
        from: 63,
        to: 63,
        skipping: &[],
    },
];

fn check_annotated_bst(section: &Value, what: &str) {
    assert_eq!(
        section["tree"],
        json!({ "struct": "struct node", "value": "value", "left": "left", "right": "right" }),
        "{what}: tree, from line 7 (line 14's copy is in a block comment)"
    );
    assert_eq!(
        section["root"],
        json!("tree"),
        "{what}: root, from line 47 (lines 48 and 90 have it in strings)"
    );
    assert_eq!(
        (&section["list"], &section["array"], &section["start"]),
        (&Value::Null, &Value::Null, &Value::Null),
        "{what}: list, array and start, null as none is annotated"
    );
    let functions: Vec<&Value> = section["operations"]
        .as_array()
        .unwrap_or_else(|| panic!("{what}: operations should be an array; section {section}"))
        .iter()
        .map(|operation| &operation["function"])
        .collect();
    assert_eq!(
        functions,
        ["insert", "search", "count", "zero"],
        "{what}: operations' functions, in the order of the annotations on lines 8-11"
    );
    for (index, expected) in ANNOTATED_BST_OPERATIONS.iter().enumerate() {
        let Operation {
            function,
            label,
            arguments,
            from,
            to,
            skipping,
        } = *expected;
        let operation = &section["operations"][index];
        let (code, lines) = function_text(ANNOTATED_BST_C, from, to, skipping);
        let arguments: Vec<Value> = arguments
            .iter()
            .map(|name| json!({ "name": name, "type": "int" }))
            .collect();
        assert_eq!(
            operation["label"],
            json!(label),
            "{what}: op({function}) label"
        );
        assert_eq!(
            operation["arguments"],
            json!(arguments),
            "{what}: op({function}) arguments"
        );
        let mut params = vec!["root"];
        params.extend(arguments.iter().map(|_| "int"));
        assert_eq!(
            operation["params"],
            json!(params),
            "{what}: op({function}) params, implicit leading root followed by int arguments"
        );
        assert_eq!(
            operation["rootAt"],
            json!(0),
            "{what}: op({function}) rootAt, 0 with no root argument"
        );
        assert_eq!(
            operation["code"].as_str(),
            Some(code.as_str()),
            "{what}: op({function}) code should be lines {from}-{to} without {skipping:?}"
        );
        assert_eq!(
            operation["lines"],
            json!(lines),
            "{what}: op({function}) lines: the source line each line of code came from"
        );
    }
}

#[test]
fn operations_are_their_definitions_past_strings_comments_prototypes_and_calls() {
    let what = "tests/fixtures/annotated_bst.c";
    check_annotated_bst(&section_of(BST, ANNOTATED_BST_C, what), what);
}

#[test]
fn a_crlf_source_gives_the_same_section() {
    let crlf = ANNOTATED_BST_C.replace('\n', "\r\n");
    let what =
        "tests/fixtures/annotated_bst.c with CRLF line endings (code is still joined with \\n)";
    check_annotated_bst(&section_of(BST, &crlf, what), what);
}

#[test]
fn a_brace_in_a_macro_continued_on_the_next_line_is_not_code() {
    let program = format!("#define OPEN_BRACE \\\n    {{\n{BST_C}");
    let source = annotated(&[r#"//@structs op(insert, "Insert")"#], &program);
    // bst.c's insert is its lines 9 to 23, here 12 to 26.
    let (code, lines) = function_text(&source, 12, 26, &[]);
    for (endings, source) in [
        ("LF", source.clone()),
        ("CRLF", source.replace('\n', "\r\n")),
    ] {
        let what =
            format!("bst.c after `#define OPEN_BRACE \\` and `{{` on the next line, {endings}");
        let insert = &section_of(BST, &source, &what)["operations"][0];
        assert_eq!(
            (&insert["code"], &insert["lines"]),
            (&json!(code), &json!(lines)),
            "{what}: op(insert) code and lines"
        );
    }
}

#[test]
fn annotations_are_read_whatever_their_spacing_and_order() {
    let tree =
        json!({ "struct": "struct node", "value": "value", "left": "left", "right": "right" });
    let insert_code = function_text(BST_C, 9, 23, &[]).0;
    let rows: [(&str, &[u8], String, Value); 8] = [
        (
            "spaces between the parts",
            BST,
            annotated(
                &[
                    "  //@structs   tree (  struct node ,value:value,   left :  left , right:right  )   ",
                ],
                BST_C,
            ),
            json!({ "tree": tree, "root": null, "list": null, "array": null, "start": null, "operations": [] }),
        ),
        (
            "tree's parts in another order, naming other fields",
            BST,
            annotated(
                &["//@structs tree(struct node, right: left, value: value, left: right)"],
                BST_C,
            ),
            json!({ "tree": { "struct": "struct node", "value": "value", "left": "right", "right": "left" },
                    "root": null, "list": null, "array": null, "start": null, "operations": [] }),
        ),
        (
            "tree naming a typedef, Tree, of struct tnode",
            TREE_TYPEDEF,
            annotated(
                &["//@structs tree(Tree, value: key, left: lo, right: hi)"],
                TREE_TYPEDEF_C,
            ),
            json!({ "tree": { "struct": "struct tnode", "value": "key", "left": "lo", "right": "hi" },
                    "root": null, "list": null, "array": null, "start": null, "operations": [] }),
        ),
        (
            "tree naming struct tnode, which Tree is a typedef of",
            TREE_TYPEDEF,
            annotated(
                &["//@structs tree(struct tnode, left: lo, right: hi, value: key)"],
                TREE_TYPEDEF_C,
            ),
            json!({ "tree": { "struct": "struct tnode", "value": "key", "left": "lo", "right": "hi" },
                    "root": null, "list": null, "array": null, "start": null, "operations": [] }),
        ),
        (
            "root alone, with spaces",
            BST,
            annotated(&["//@structs    root(  tree )"], BST_C),
            json!({ "tree": null, "root": "tree", "list": null, "array": null, "start": null, "operations": [] }),
        ),
        (
            "an op with no arguments, alone",
            BST,
            annotated(&[r#"//@structs op(insert, "Insert")"#], BST_C),
            json!({ "tree": null, "root": null, "list": null, "array": null, "start": null, "operations": [
                { "function": "insert", "label": "Insert", "arguments": [], "params": ["root"], "rootAt": 0,
                  "code": insert_code, "lines": (10..=24).collect::<Vec<_>>() },
            ] }),
        ),
        (
            "an op with two arguments and a label with a comma and parentheses",
            BST,
            annotated(
                &[r#"//@structs op( insert , "Insert (a, b)" , value : int, count: int )"#],
                BST_C,
            ),
            json!({ "tree": null, "root": null, "list": null, "array": null, "start": null, "operations": [
                { "function": "insert", "label": "Insert (a, b)",
                  "arguments": [{ "name": "value", "type": "int" }, { "name": "count", "type": "int" }], "params": ["root", "int", "int"], "rootAt": 0,
                  "code": insert_code, "lines": (10..=24).collect::<Vec<_>>() },
            ] }),
        ),
        (
            "two ops, annotated in the opposite order to their definitions",
            BST,
            format!(
                "{}\n{BST_C}int size(struct node *root) {{ return 0; }}\n",
                [
                    r#"//@structs op(size, "Size")"#,
                    r#"//@structs op(insert, "Insert", value: int)"#
                ]
                .join("\n")
            ),
            json!({ "tree": null, "root": null, "list": null, "array": null, "start": null, "operations": [
                { "function": "size", "label": "Size", "arguments": [], "params": ["root"], "rootAt": 0,
                  "code": "int size(struct node *root) { return 0; }", "lines": [35] },
                { "function": "insert", "label": "Insert", "arguments": [{ "name": "value", "type": "int" }], "params": ["root", "int"], "rootAt": 0,
                  "code": insert_code, "lines": (11..=25).collect::<Vec<_>>() },
            ] }),
        ),
    ];
    for (what, wasm, source, expected) in rows {
        let what = format!("{what}: {}", source.lines().next().unwrap_or(""));
        assert_eq!(
            section_of(wasm, &source, &what),
            expected,
            "{what}: structs.visual"
        );
    }
}
