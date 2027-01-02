//! The `array` annotation, `data` and `size` op arguments, and `params` in
//! the `structs.visual` section `instrument(wasm, source)` adds. See
//! "`sorting.c` for Bubble, Insertion and Selection, and `//@structs array`
//! (step 8a)" in docs/structs-compiler.md. Their errors are in
//! visual_array_errors.rs.

mod common;

use common::{
    BST, BST_C, LINKED_LIST, LIST, LIST_C, LIST_TYPEDEF, LIST_TYPEDEF_C, TREE, TREE_AND_LIST,
    TREE_AND_LIST_C, annotated, custom_sections,
};
use serde_json::{Value, json};
use structs_instrumenter::instrument;

const ARRAY: &str = "//@structs array(struct node, data: next, size: value)";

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

/// The `code` and `lines` of the function whose definition starts with `first`.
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
    params: &[&str],
    root_at: Option<usize>,
) -> Value {
    let (code, lines) = definition(source, first);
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

#[test]
fn an_array_with_start_and_data_size_ops_gets_the_section_the_spec_shows() {
    let annotations = [
        ARRAY,
        "//@structs start(create_new_list)",
        r#"//@structs op(prepend, "Append", value: int, array: root)"#,
        r#"//@structs op(size, "Bubble sort", arr: data, arr_size: size)"#,
    ];
    let source = annotated(&annotations, LIST_C);
    let what = "LIST_C with array, start, op(prepend, value: int, array: root) and op(size, arr: data, arr_size: size)";

    assert_eq!(
        section_of(LINKED_LIST, &source, what),
        json!({
            "tree": null,
            "list": null,
            "array": { "struct": "struct node", "data": "next", "size": "value", "state": null },
            "root": null,
            "start": "create_new_list",
            "operations": [
                op_json(
                    &source,
                    "void prepend(",
                    "prepend",
                    "Append",
                    &["value"],
                    &["int", "root"],
                    Some(1),
                ),
                op_json(
                    &source,
                    "int size(",
                    "size",
                    "Bubble sort",
                    &[],
                    &["data", "size"],
                    None,
                ),
            ],
        }),
        "{what}: structs.visual should record array, params in order, and rootAt null when an op takes data/size without root"
    );
}

#[test]
fn array_parts_can_be_in_any_order_and_name_a_typedef() {
    let array = |struct_name: &str, data: &str, size: &str| json!({ "struct": struct_name, "data": data, "size": size, "state": null });
    let rows = [
        (
            "spaces between the parts",
            LINKED_LIST,
            annotated(
                &["  //@structs   array (  struct node ,data:next,   size :  value  )   "],
                LIST_C,
            ),
            array("struct node", "next", "value"),
        ),
        (
            "size before data",
            LINKED_LIST,
            annotated(
                &["//@structs array(struct node, size: value, data: next)"],
                LIST_C,
            ),
            array("struct node", "next", "value"),
        ),
        (
            "naming List, a typedef of struct lnode",
            LIST_TYPEDEF,
            annotated(
                &["//@structs array(List, data: link, size: item)"],
                LIST_TYPEDEF_C,
            ),
            array("struct lnode", "link", "item"),
        ),
        (
            "naming struct lnode, which List is a typedef of, size first",
            LIST_TYPEDEF,
            annotated(
                &["//@structs array(struct lnode, size: item, data: link)"],
                LIST_TYPEDEF_C,
            ),
            array("struct lnode", "link", "item"),
        ),
        (
            "tabs separating parts",
            LINKED_LIST,
            annotated(
                &["//@structs\tarray(\tstruct node,\tdata:\tnext,\tsize:\tvalue\t)"],
                LIST_C,
            ),
            array("struct node", "next", "value"),
        ),
    ];
    for (what, wasm, source, expected) in rows {
        let what = format!("{what}: {}", source.lines().next().unwrap_or(""));
        assert_eq!(
            section_of(wasm, &source, &what),
            json!({ "tree": null, "list": null, "array": expected, "root": null, "start": null, "operations": [] }),
            "{what}: structs.visual, array.struct being the struct's own name"
        );
    }
}

#[test]
fn data_and_size_arguments_preserve_order_and_combine_with_int_and_root() {
    type Row<'a> = (
        &'a str,
        &'a str,
        &'a [&'a str],
        &'a [&'a str],
        Option<usize>,
    );
    let rows: [Row; 7] = [
        (
            "data then size, no root",
            r#"//@structs op(move, "Sort", arr: data, n: size)"#,
            &[],
            &["data", "size"],
            None,
        ),
        (
            "size before data, no root",
            r#"//@structs op(move, "Sort", n: size, arr: data)"#,
            &[],
            &["size", "data"],
            None,
        ),
        (
            "data alone, no implicit root",
            r#"//@structs op(move, "Touch", arr: data)"#,
            &[],
            &["data"],
            None,
        ),
        (
            "size alone, no implicit root",
            r#"//@structs op(move, "Len", n: size)"#,
            &[],
            &["size"],
            None,
        ),
        (
            "data, int, size, no root",
            r#"//@structs op(move, "Slice", arr: data, lo: int, n: size)"#,
            &["lo"],
            &["data", "int", "size"],
            None,
        ),
        (
            "data, root, size, int",
            r#"//@structs op(move, "Mix", arr: data, box: root, n: size, v: int)"#,
            &["v"],
            &["data", "root", "size", "int"],
            Some(1),
        ),
        (
            "int, root, data",
            r#"//@structs op(move, "Mix2", v: int, box: root, arr: data)"#,
            &["v"],
            &["int", "root", "data"],
            Some(1),
        ),
    ];
    for (what, annotation, arguments, params, root_at) in rows {
        let source = annotated(&[ARRAY, annotation], LIST_C);
        let what = format!("LIST_C with {what}: {annotation}");
        assert_eq!(
            section_of(LINKED_LIST, &source, &what)["operations"],
            json!([op_json(
                &source,
                "void move(",
                "move",
                annotation.split('"').nth(1).unwrap(),
                arguments,
                params,
                root_at,
            )]),
            "{what}: params should match declaration order and rootAt should be {root_at:?}"
        );
    }
}

#[test]
fn an_op_using_data_or_size_can_appear_before_array_in_the_file() {
    let source = annotated(
        &[
            r#"//@structs op(size, "Bubble sort", arr: data, arr_size: size)"#,
            ARRAY,
        ],
        LIST_C,
    );
    let what = "LIST_C with op(size, arr: data, arr_size: size) on line 1 and array(...) on line 2";
    let section = section_of(LINKED_LIST, &source, what);
    assert_eq!(
        section["array"],
        json!({ "struct": "struct node", "data": "next", "size": "value", "state": null }),
        "{what}: array"
    );
    assert_eq!(
        (
            &section["operations"][0]["params"],
            &section["operations"][0]["rootAt"]
        ),
        (&json!(["data", "size"]), &Value::Null),
        "{what}: op(size) params and rootAt when op precedes array"
    );
}

#[test]
fn a_program_can_combine_tree_list_and_array() {
    let annotations = [
        "//@structs tree(struct tnode, value: key, left: left, right: right)",
        "//@structs list(struct lnode, value: value, next: next)",
        "//@structs array(struct lnode, data: next, size: value)",
        "//@structs root(root)",
        r#"//@structs op(push, "Push", value: int)"#,
    ];
    let source = annotated(&annotations, TREE_AND_LIST_C);
    let what = "e2e/programs/tree_and_list.c with tree, list and array together";
    let section = section_of(TREE_AND_LIST, &source, what);
    assert_eq!(
        (&section["tree"], &section["list"], &section["array"]),
        (
            &json!({ "struct": "struct tnode", "value": "key", "left": "left", "right": "right" }),
            &json!({ "struct": "struct lnode", "value": "value", "next": "next" }),
            &json!({ "struct": "struct lnode", "data": "next", "size": "value", "state": null }),
        ),
        "{what}: structs.visual should keep tree, list and array together"
    );
}

#[test]
fn existing_tree_and_list_annotations_keep_null_array_and_explicit_params() {
    let bst_source = annotated(
        &[
            TREE,
            "//@structs root(tree)",
            r#"//@structs op(insert, "Insert", value: int)"#,
        ],
        BST_C,
    );
    let bst = section_of(BST, &bst_source, "BST_C with tree, root and op(insert)");
    assert_eq!(
        (
            &bst["array"],
            &bst["operations"][0]["params"],
            &bst["operations"][0]["rootAt"]
        ),
        (&Value::Null, &json!(["root", "int"]), &json!(0)),
        "BST_C with tree, root and op(insert): array is null, params is [\"root\", \"int\"], rootAt is 0"
    );

    let list_source = annotated(
        &[
            LIST,
            "//@structs start(create_new_list)",
            r#"//@structs op(prepend, "Prepend", value: int, list: root)"#,
        ],
        LIST_C,
    );
    let list = section_of(
        LINKED_LIST,
        &list_source,
        "LIST_C with list, start and op(prepend)",
    );
    assert_eq!(
        (
            &list["array"],
            &list["operations"][0]["params"],
            &list["operations"][0]["rootAt"]
        ),
        (&Value::Null, &json!(["int", "root"]), &json!(1)),
        "LIST_C with list, start and op(prepend): array is null, params is [\"int\", \"root\"], rootAt is 1"
    );
}
