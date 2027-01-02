// linked_list.c's five operations with every name changed, line for line, so
// each operation's lines are numbered as the page's are: struct link (key,
// after) is struct node (value, next); struct chain is struct list, whose list
// field, `first`, isn't its first field and has another link pointer after it
// that stays NULL. The chain comes first in each operation. walker and trail
// are curr and prev, fresh is the new node, wanted and spot are value and index.
#include <stdlib.h>

//@structs list(struct link, next: after, value: key)
struct link {
    struct link *after;
    int key;
};

struct chain {
    int size;
    struct link *first;
    struct link *spare;
};

//@structs start(new_chain)
struct chain *new_chain(void) {
    struct chain *chain = malloc(sizeof(struct chain));
    chain->size = 0;
    chain->first = NULL;
    chain->spare = NULL;
    return chain;
}

struct link *new_link(int key) {
    struct link *fresh = malloc(sizeof(struct link));
    fresh->key = key;
    fresh->after = NULL;
    return fresh;
}

//@structs op(push_front, "Push front", chain: root, wanted: int)
void push_front(struct chain *chain, int wanted) {
    struct link *fresh = new_link(wanted);
    fresh->after = chain->first;
    chain->first = fresh;
}

//@structs op(push_back, "Push back", chain: root, wanted: int)
void push_back(struct chain *chain, int wanted) {
    struct link *fresh = new_link(wanted);
    if (chain->first == NULL) {
        chain->first = fresh;
        return;
    }

    struct link *walker = chain->first;
    while (walker->after != NULL) {
        walker = walker->after;
    }

    walker->after = fresh;
}

//@structs op(put, "Put", chain: root, wanted: int, spot: int)
void put(struct chain *chain, int wanted, int spot) {
    struct link *fresh = new_link(wanted);
    if (spot == 0) {
        fresh->after = chain->first;
    }

    if (spot == 0 || chain->first == NULL) {
        chain->first = fresh;
        return;
    }

    int at = 0;
    struct link *walker = chain->first;
    while (at < spot - 1 && walker->after != NULL) {
        at++;
        walker = walker->after;
    }

    fresh->after = walker->after;
    walker->after = fresh;
}

//@structs op(find, "Find", chain: root, wanted: int)
int find(struct chain *chain, int wanted) {
    struct link *walker = chain->first;
    while (walker != NULL && walker->key != wanted) {
        walker = walker->after;
    }
    return walker != NULL;
}

//@structs op(cut, "Cut", chain: root, spot: int)
void cut(struct chain *chain, int spot) {
    struct link *trail = NULL;
    struct link *walker = chain->first;
    int at = 0;
    while (at < spot) {
        trail = walker;
        walker = walker->after;
        at++;
    }

    if (trail == NULL) {
        chain->first = chain->first->after;
    } else {
        trail->after = walker->after;
    }
    free(walker);
}
