#include <stddef.h>

// One struct for each way a field can, or can't, point to its own struct, so
// can or can't be a list's next (structRoles.links.test.tsx). main has a
// variable of each, as the debugger is only told of the types variables use.

struct plain { int value; struct plain *next; };

typedef struct named Named;
struct named { int value; Named *next; };

typedef struct linked *Link;
struct linked { int value; Link next; };

struct to_const { int value; const struct to_const *next; };
struct fixed { int value; struct fixed *const next; };

typedef struct renamed Renamed;
typedef const Renamed Again;
typedef Again *RenamedLink;
struct renamed { int value; volatile RenamedLink next; };

typedef struct both Both;
struct both_box { int size; };
struct both { int value; struct both_box *box; Both *next; };

typedef struct twoway Twoway;
struct twoway { int value; Twoway *prev; struct twoway *next; };

struct boxed_box { int size; };
struct boxed { int value; struct boxed_box *box; };

struct indirect { int value; struct indirect **next; };

typedef struct indirect_link *IndirectLink;
struct indirect_link { int value; IndirectLink *next; };

struct other { int value; struct plain *next; };
struct unlinked { int value; int *next; };

int main(void) {
    struct plain *plain = NULL;
    Named *named = NULL;
    Link linked = NULL;
    struct to_const *to_const = NULL;
    struct fixed *fixed = NULL;
    Renamed *renamed = NULL;
    Both *both = NULL;
    Twoway *twoway = NULL;
    struct boxed *boxed = NULL;
    struct indirect *indirect = NULL;
    IndirectLink indirect_link = NULL;
    struct other *other = NULL;
    struct unlinked *unlinked = NULL;
    return 0;
}
