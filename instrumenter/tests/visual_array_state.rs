//! The optional `state` part of `//@structs array(...)`: what it adds to the
//! `structs.visual` section, and the errors that start `line N: `. See "The
//! hash table page in C (steps 10a to 10c)" in docs/structs-compiler.md.

mod common;

use common::{LINKED_LIST, LIST_C, TREE_TYPEDEF, TREE_TYPEDEF_C, annotated, custom_sections};
use serde_json::{Value, json};
use structs_instrumenter::instrument;

/// The `array` of the `structs.visual` section that `annotation`, on line 1 of
/// tree_typedef.c, gives. Its `Tree` has `int key` and the pointers `lo` and
/// `hi`, so each part can name a field of its own.
fn array_of(annotation: &str) -> Value {
    let source = annotated(&[annotation], TREE_TYPEDEF_C);
    let output = instrument(TREE_TYPEDEF, &source).unwrap_or_else(|error| {
        panic!("tree_typedef.c with {annotation}: instrument() should succeed, but failed: {error}")
    });
    let sections = custom_sections(&output, "structs.visual");
    assert_eq!(
        sections.len(),
        1,
        "tree_typedef.c with {annotation}: structs.visual sections"
    );
    let section: Value = serde_json::from_str(&sections[0]).unwrap_or_else(|error| {
        panic!(
            "tree_typedef.c with {annotation}: structs.visual should be JSON, but: {error}; it was {}",
            sections[0]
        )
    });
    section["array"].clone()
}

/// Every order of `items`.
fn orders(items: &[&'static str]) -> Vec<Vec<&'static str>> {
    if items.is_empty() {
        return vec![vec![]];
    }
    (0..items.len())
        .flat_map(|first| {
            let mut rest = items.to_vec();
            let head = rest.remove(first);
            orders(&rest).into_iter().map(move |mut order| {
                order.insert(0, head);
                order
            })
        })
        .collect()
}

#[test]
fn state_names_a_field_with_the_parts_in_any_order() {
    let all = orders(&["data: lo", "size: key", "state: hi"]);
    assert_eq!(all.len(), 6, "test setup: orders of three parts");
    for parts in all {
        let annotation = format!("//@structs array(struct tnode, {})", parts.join(", "));
        assert_eq!(
            array_of(&annotation),
            json!({ "struct": "struct tnode", "data": "lo", "size": "key", "state": "hi" }),
            "tree_typedef.c with {annotation}: structs.visual's array, the same whatever the order of the parts"
        );
    }
}

#[test]
fn state_works_through_a_typedef_and_without_spaces() {
    for annotation in [
        "//@structs array(Tree, state: hi, data: lo, size: key)",
        "//@structs array(struct tnode,data:lo,size:key,state:hi)",
        "//@structs\tarray( Tree ,\tdata :lo , size\t: key,state  :  hi )",
    ] {
        assert_eq!(
            array_of(annotation),
            json!({ "struct": "struct tnode", "data": "lo", "size": "key", "state": "hi" }),
            "tree_typedef.c with {annotation}: structs.visual's array, with the struct's own name"
        );
    }
}

#[test]
fn state_is_null_when_it_is_not_given() {
    for annotation in [
        "//@structs array(struct tnode, data: lo, size: key)",
        "//@structs array(struct tnode, size: key, data: lo)",
    ] {
        assert_eq!(
            array_of(annotation),
            json!({ "struct": "struct tnode", "data": "lo", "size": "key", "state": null }),
            "tree_typedef.c with {annotation}, which has no state: structs.visual's array"
        );
    }
}

/// `annotation`, on line 2 of linked_list.c, should be an error that starts
/// `line 2: ` and contains each of `names`.
fn check_error(what: &str, annotation: &str, names: &[&str]) {
    let source = annotated(&["// an array with a state", annotation], LIST_C);
    let error = match instrument(LINKED_LIST, &source) {
        Ok(_) => {
            panic!("array {what}, {annotation}: instrument() should fail, but succeeded")
        }
        Err(error) => error,
    };
    assert!(
        error.starts_with("line 2: "),
        "array {what}, {annotation}: the error should start with \"line 2: \"; got {error:?}"
    );
    for name in names {
        assert!(
            error.contains(name),
            "array {what}, {annotation}: the error should have {name:?} in it; got {error:?}"
        );
    }
}

#[test]
fn a_state_that_cannot_be_used_is_an_error() {
    let rows: [(&str, &str, &[&str]); 4] = [
        (
            "with its state twice, on the same field",
            "//@structs array(struct node, data: next, size: value, state: next, state: next)",
            &["state", "twice"],
        ),
        (
            "with its state twice, on different fields and apart",
            "//@structs array(struct node, state: next, data: next, state: value, size: value)",
            &["state", "twice"],
        ),
        (
            "with a state field that struct node doesn't have",
            "//@structs array(struct node, data: next, size: value, state: flags)",
            &["flags", "struct node"],
        ),
        (
            "with a state that names no field",
            "//@structs array(struct node, data: next, size: value, state:)",
            &["state"],
        ),
    ];
    for (what, annotation, names) in rows {
        check_error(what, annotation, names);
    }
}

#[test]
fn data_and_size_are_still_needed_with_a_state() {
    let rows: [(&str, &str, &[&str]); 3] = [
        (
            "with a state and no data",
            "//@structs array(struct node, size: value, state: next)",
            &["missing", "`data`"],
        ),
        (
            "with a state and no size",
            "//@structs array(struct node, data: next, state: next)",
            &["missing", "`size`"],
        ),
        (
            "with only a state",
            "//@structs array(struct node, state: next)",
            &["missing"],
        ),
    ];
    for (what, annotation, names) in rows {
        check_error(what, annotation, names);
    }
}

#[test]
fn an_unknown_part_of_an_array_lists_data_size_or_state() {
    for (what, annotation, part) in [
        (
            "with an unknown part beside a state",
            "//@structs array(struct node, data: next, size: value, state: next, capacity: value)",
            "capacity",
        ),
        (
            "with states for state",
            "//@structs array(struct node, data: next, size: value, states: next)",
            "states",
        ),
        (
            "with State, as parts are lower-case",
            "//@structs array(struct node, data: next, size: value, State: next)",
            "State",
        ),
    ] {
        check_error(
            what,
            annotation,
            &[&format!("`{part}`"), "data, size or state"],
        );
    }
}

#[test]
fn a_tree_and_a_list_have_no_state_part() {
    for (what, annotation, choices) in [
        (
            "tree",
            "//@structs tree(struct node, value: value, left: next, right: next, state: next)",
            "value, left or right",
        ),
        (
            "list",
            "//@structs list(struct node, value: value, next: next, state: next)",
            "value or next",
        ),
    ] {
        check_error(
            &format!("is not a {what}, whose unknown part is `state`"),
            annotation,
            &["`state`", choices],
        );
    }
}
