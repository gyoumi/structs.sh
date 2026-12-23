#include <stdbool.h>
#include <stddef.h>

// Structs that are and aren't tree nodes, for findTrees' tests. Each one is
// used by a variable in main, so it's in the program's debug info.

enum colour { RED, BLACK };
typedef int Key;
typedef struct linked *Link;
typedef struct via_typedef ViaTypedef;

// Tree nodes.
struct plain { int value; struct plain *left; struct plain *right; };
typedef struct linked { int value; Link left; Link right; } Linked;
struct via_typedef { int value; ViaTypedef *left; ViaTypedef *right; };
struct qualified {
    const int value;
    struct qualified *const left;
    const volatile struct qualified *right;
};
struct backwards { struct backwards *right; int value; struct backwards *left; };
struct camel { int value; struct camel *leftChild; struct camel *rightChild; };
struct snake { int value; struct snake *p_left; struct snake *p_right; };
struct letters { int value; struct letters *l; struct letters *r; };
struct childs { int value; struct childs *lchild; struct childs *rchild; };
struct shouty { int value; struct shouty *LEFT; struct shouty *Right; };
struct mixed_case { int value; struct mixed_case *LeftChild; struct mixed_case *rightCHILD; };
struct parented { int value; struct parented *parent; struct parented *left; struct parented *right; };
struct four_links { int value; struct four_links *left, *right, *lchild, *rchild; };
struct heights { int height; int key; struct heights *left; struct heights *right; };
struct letter { struct letter *left; char letter; struct letter *right; };
struct coloured { struct coloured *left, *right; enum colour colour; int value; };
struct flagged { struct flagged *left; _Bool flag; struct flagged *right; };
struct weighed { struct weighed *left, *right; double weight; };
struct bits { unsigned tag : 4; unsigned more : 4; struct bits *left, *right; int value; };
struct keyed { const Key key; struct keyed *left, *right; };
struct named { struct named *left, *right; char *label; char name[8]; char other[4]; };
struct number_later { char name[8]; struct number_later *left, *right; long count; };

// Not tree nodes.
struct dlist { int value; struct dlist *prev; struct dlist *next; };
struct slist { int value; struct slist *next; };
struct pair { int value; struct pair *a; struct pair *b; };
struct only_left { int value; struct only_left *left; };
struct elsewhere { int value; struct plain *left; struct plain *right; };
struct indirect { int value; struct indirect **left; struct indirect **right; };
struct no_value { struct no_value *left, *right; char *label; int counts[3]; struct plain inside; };

int main(void) {
    struct plain *plain = NULL;
    Linked *linked = NULL;
    struct via_typedef *via_typedef = NULL;
    struct qualified *qualified = NULL;
    struct backwards *backwards = NULL;
    struct camel *camel = NULL;
    struct snake *snake = NULL;
    struct letters *letters = NULL;
    struct childs *childs = NULL;
    struct shouty *shouty = NULL;
    struct mixed_case *mixed_case = NULL;
    struct parented *parented = NULL;
    struct four_links *four_links = NULL;
    struct heights *heights = NULL;
    struct letter *letter = NULL;
    struct coloured *coloured = NULL;
    struct flagged *flagged = NULL;
    struct weighed *weighed = NULL;
    struct bits *bits = NULL;
    struct keyed *keyed = NULL;
    struct named *named = NULL;
    struct number_later *number_later = NULL;
    struct dlist *dlist = NULL;
    struct slist *slist = NULL;
    struct pair *pair = NULL;
    struct only_left *only_left = NULL;
    struct elsewhere *elsewhere = NULL;
    struct indirect *indirect = NULL;
    struct no_value *no_value = NULL;
    return 0;
}
