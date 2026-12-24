//! Fixtures and helpers shared by the visual*.rs tests.
//!
//! The struct and field names in an annotation are checked against the wasm's
//! debug info, and everything else against the source text, so one fixture is
//! paired with many sources (see fixtures/README.md).

// Each test file uses only some of these.
#![allow(dead_code)]

use wasmparser::{Parser, Payload};

/// e2e/programs/bst.c compiled: `struct node { int value; struct node *left, *right; }`.
pub const BST: &[u8] = include_bytes!("../fixtures/bst.wasm");
pub const BST_C: &str = include_str!("../../../e2e/programs/bst.c");
/// fixtures/tree_typedef.c compiled: `typedef struct tnode { int key; struct tnode *lo, *hi; } Tree`.
pub const TREE_TYPEDEF: &[u8] = include_bytes!("../fixtures/tree_typedef.wasm");
pub const TREE_TYPEDEF_C: &str = include_str!("../fixtures/tree_typedef.c");
/// A program with bst.c's struct, full of braces, quotes and `//@structs`
/// text in strings and comments. Tests use its line numbers.
pub const ANNOTATED_BST_C: &str = include_str!("../fixtures/annotated_bst.c");

/// e2e/programs/linked_list.c compiled: `struct node { int value; struct node *next; }`.
pub const LINKED_LIST: &[u8] = include_bytes!("../fixtures/linked_list.wasm");
/// e2e/programs/tree_and_list.c compiled: `struct tnode { int key; struct tnode *left, *right; }`
/// and `struct lnode { int value; struct lnode *next; }`.
pub const TREE_AND_LIST: &[u8] = include_bytes!("../fixtures/tree_and_list.wasm");
pub const TREE_AND_LIST_C: &str = include_str!("../../../e2e/programs/tree_and_list.c");
/// fixtures/list_typedef.c compiled: `typedef struct lnode { int item; struct lnode *link; } List`.
pub const LIST_TYPEDEF: &[u8] = include_bytes!("../fixtures/list_typedef.wasm");
pub const LIST_TYPEDEF_C: &str = include_str!("../fixtures/list_typedef.c");

/// fixtures/unnamed_structs.c compiled: `typedef struct { int value; void *next; } Node` and
/// `typedef struct { int value; void *left, *right; } Leaf`, structs with no name.
pub const UNNAMED_STRUCTS: &[u8] = include_bytes!("../fixtures/unnamed_structs.wasm");
pub const UNNAMED_STRUCTS_C: &str = include_str!("../fixtures/unnamed_structs.c");
/// fixtures/unused_typedefs.c compiled: `typedef struct node {...} Node` and
/// `typedef struct tnode {...} Tree`, each typedef used only in a `sizeof`, so
/// clang leaves it out of the debug info.
pub const UNUSED_TYPEDEFS: &[u8] = include_bytes!("../fixtures/unused_typedefs.wasm");
pub const UNUSED_TYPEDEFS_C: &str = include_str!("../fixtures/unused_typedefs.c");

/// A list program in the shape of linked_list.c (docs/structs-compiler.md,
/// section 14), with the struct and field names of LINKED_LIST. Its functions
/// take the list last and change it in place.
pub const LIST_C: &str = "#include <stdlib.h>

struct node {
    int value;
    struct node *next;
};

struct list {
    struct node *head;
};

struct list *create_new_list(void) {
    struct list *list = malloc(sizeof(struct list));
    list->head = NULL;
    return list;
}

void prepend(int value, struct list *list) {
    struct node *n = malloc(sizeof(struct node));
    n->value = value;
    n->next = list->head;
    list->head = n;
}

int search(int value, struct list *list) {
    struct node *curr = list->head;
    while (curr != NULL && curr->value != value) {
        curr = curr->next;
    }
    return curr != NULL;
}

void move(int from, struct list *list, int to) {
    list->head = list->head;
}

int size(struct list *list) {
    return 0;
}
";

pub const LIST: &str = "//@structs list(struct node, value: value, next: next)";

pub const TREE: &str = "//@structs tree(struct node, value: value, left: left, right: right)";

/// `program` with `annotations` as its first lines.
pub fn annotated(annotations: &[&str], program: &str) -> String {
    format!("{}\n{program}", annotations.join("\n"))
}

/// The custom sections named `name`, as text.
pub fn custom_sections(wasm: &[u8], name: &str) -> Vec<String> {
    let mut found = Vec::new();
    for payload in Parser::new(0).parse_all(wasm) {
        if let Payload::CustomSection(section) = payload.expect("a readable module")
            && section.name() == name
        {
            found.push(String::from_utf8(section.data().to_vec()).unwrap());
        }
    }
    found
}
