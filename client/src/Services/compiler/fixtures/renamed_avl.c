// avl.c's insert and delete, line for line, with every name changed: the
// functions, the struct (seen through a typedef), its fields (in another
// order), the parameters and the variables. treeSteps should give the same
// steps for it as for avl.c.
#include <stdlib.h>

//@structs tree(Leaf, value: key, left: lo, right: hi)
typedef struct leaf {
    struct leaf *hi;
    int tall;
    int key;
    struct leaf *lo;
} Leaf;

Leaf *sprout(int wanted) {
    Leaf *fresh = malloc(sizeof(Leaf));
    fresh->key = wanted;
    fresh->tall = 1;
    fresh->lo = NULL;
    fresh->hi = NULL;
    return fresh;
}

int tallness(Leaf *here) {
    return here == NULL ? 0 : here->tall;
}

void measure(Leaf *here) {
    int low = tallness(here->lo);
    int high = tallness(here->hi);
    here->tall = (low > high ? low : high) + 1;
}

// How much taller the low side is than the high one.
int lean(Leaf *here) {
    return tallness(here->lo) - tallness(here->hi);
}

Leaf *spin_left(Leaf *here) {
    Leaf *top = here->hi;
    here->hi = top->lo;
    top->lo = here;
    measure(here);
    measure(top);
    return top;
}

Leaf *spin_right(Leaf *here) {
    Leaf *top = here->lo;
    here->lo = top->hi;
    top->hi = here;
    measure(here);
    measure(top);
    return top;
}

Leaf *lowest(Leaf *here) {
    while (here->lo != NULL)
        here = here->lo;
    return here;
}

//@structs op(plant, "Plant", wanted: int)
Leaf *plant(Leaf *here, int wanted) {
    if (here == NULL)
        return sprout(wanted);
    if (wanted < here->key)
        here->lo = plant(here->lo, wanted);
    else if (wanted > here->key)
        here->hi = plant(here->hi, wanted);
    else if (wanted == here->key)
        return here;

    measure(here);
    int tilt = lean(here);
    if (tilt > 1) {
        if (wanted > here->lo->key)
            here->lo = spin_left(here->lo);
        return spin_right(here);
    } else if (tilt < -1) {
        if (wanted < here->hi->key)
            here->hi = spin_right(here->hi);
        return spin_left(here);
    } else {
        return here;
    }
}

//@structs op(uproot, "Uproot", wanted: int)
Leaf *uproot(Leaf *here, int wanted) {
    if (here == NULL) {
        return here;
    } else if (wanted < here->key) {
        here->lo = uproot(here->lo, wanted);
    } else if (wanted > here->key) {
        here->hi = uproot(here->hi, wanted);
    } else {
        if (here->lo == NULL) {
            Leaf *spare = here->hi;
            free(here);
            return spare;
        } else if (here->hi == NULL) {
            Leaf *spare = here->lo;
            free(here);
            return spare;
        } else {
            Leaf *next = lowest(here->hi);
            here->key = next->key;
            here->hi = uproot(here->hi, next->key);
        }
    }

    measure(here);
    int tilt = lean(here);
    if (tilt > 1) {
        if (lean(here->lo) < 0) {
            here->lo = spin_left(here->lo);
        }
        return spin_right(here);
    } else if (tilt < -1) {
        if (lean(here->hi) > 0) {
            here->hi = spin_right(here->hi);
        }
        return spin_left(here);
    }
    return here;
}
