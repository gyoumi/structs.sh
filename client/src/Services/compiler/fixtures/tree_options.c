#include <stddef.h>

// Structs for treeOptions' tests (docs/structs-compiler.md, section 11): which
// fields can be a tree's value, and which of them are a char shown as a
// letter. Each struct is used by a variable in main, so it's in the debug info.

typedef char Letter;
typedef const char ConstLetter;
typedef signed char Small;
typedef struct chars *CharsLink;

struct chars {
    char plain;
    const char constant;
    Letter typedefd;
    const Letter const_typedefd;
    ConstLetter typedef_of_const;
    signed char small;
    unsigned char byte;
    Small typedef_small;
    char text[4];
    char *pointer;
    CharsLink left;
    CharsLink right;
};
union letters_union { char c; union letters_union *left, *right; };
struct one_link { char c; struct one_link *next; };
struct no_value { char *label; struct no_value *left, *right; };
struct other_links { int value; struct chars *left, *right; };

int main(void) {
    struct chars *chars = NULL;
    union letters_union *letters_union = NULL;
    struct one_link *one_link = NULL;
    struct no_value *no_value = NULL;
    struct other_links *other_links = NULL;
    return 0;
}
