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
struct lchild_first { int value; struct lchild_first *lchild, *left, *right, *rchild; };
struct right_first { int value; struct right_first *right, *lchild, *left, *rchild; };
struct rights_first { int value; struct rights_first *rchild, *right, *left, *lchild; };
struct nested_pairs { int value; struct nested_pairs *left, *lchild, *rchild, *right; };
struct lone_lchild { int value; struct lone_lchild *lchild, *left, *right; };
struct heights { int height; int key; struct heights *left; struct heights *right; };
struct letter { struct letter *left; char letter; struct letter *right; };
struct coloured { struct coloured *left, *right; enum colour colour; int value; };
struct flagged { struct flagged *left; _Bool flag; struct flagged *right; };
struct threaded { bool lthread, rthread; float weight; struct threaded *left, *right; };
struct tinted { enum { PALE, DARK } tint; char name[8]; struct tinted *left, *right; };
struct hued { _Bool seen; enum colour hue; struct hued *left, *right; };
struct weighed { struct weighed *left, *right; double weight; };
struct bits { unsigned tag : 4; unsigned more : 4; struct bits *left, *right; int value; };
struct keyed { const Key key; struct keyed *left, *right; };
struct named { struct named *left, *right; char *label; char name[8]; char other[4]; };
struct number_later { char name[8]; struct number_later *left, *right; long count; };
struct signed_name { struct signed_name *left, *right; char *label; signed char name[8]; };
struct unsigned_name { struct unsigned_name *left, *right; unsigned char name[4]; char other[4]; };

// Not tree nodes.
struct dlist { int value; struct dlist *prev; struct dlist *next; };
struct slist { int value; struct slist *next; };
struct pair { int value; struct pair *a; struct pair *b; };
struct only_left { int value; struct only_left *left; };
struct elsewhere { int value; struct plain *left; struct plain *right; };
struct indirect { int value; struct indirect **left; struct indirect **right; };
union overlaid { int value; union overlaid *left, *right; };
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
    struct lchild_first *lchild_first = NULL;
    struct right_first *right_first = NULL;
    struct rights_first *rights_first = NULL;
    struct nested_pairs *nested_pairs = NULL;
    struct lone_lchild *lone_lchild = NULL;
    struct heights *heights = NULL;
    struct letter *letter = NULL;
    struct coloured *coloured = NULL;
    struct flagged *flagged = NULL;
    struct threaded *threaded = NULL;
    struct tinted *tinted = NULL;
    struct hued *hued = NULL;
    struct weighed *weighed = NULL;
    struct bits *bits = NULL;
    struct keyed *keyed = NULL;
    struct named *named = NULL;
    struct number_later *number_later = NULL;
    struct signed_name *signed_name = NULL;
    struct unsigned_name *unsigned_name = NULL;
    struct dlist *dlist = NULL;
    struct slist *slist = NULL;
    struct pair *pair = NULL;
    struct only_left *only_left = NULL;
    struct elsewhere *elsewhere = NULL;
    struct indirect *indirect = NULL;
    union overlaid *overlaid = NULL;
    struct no_value *no_value = NULL;
    return 0;
}
