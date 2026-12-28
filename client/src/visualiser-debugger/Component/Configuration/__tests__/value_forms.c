#include <stdlib.h>

// One struct for each kind of value a list's node can have, for what the node
// shows (structRoles.values.test.ts, Configuration.nodeData.test.tsx). Nearly
// all declare next first, which used to be shown instead. main makes one node
// of each, all zero but for what it sets, and @made is where they're all made.

typedef int Item;
typedef Item Again;
typedef const Again Fixed;
typedef char Letter;
typedef const Letter Mark;
typedef char Name[8];
typedef _Bool Flag;
enum colour { RED, GREEN };
typedef enum { CLUBS, HEARTS } Suit;
struct pair { int a; int b; };
typedef struct pair Pair;
union either { int whole; char letter; };

struct item { struct item *next; Item value; };
struct again { struct again *next; Again value; };
struct fixed { struct fixed *next; Fixed value; };
struct natural { struct natural *next; unsigned value; };
struct long_int { struct long_int *next; long value; };
struct longest { struct longest *next; unsigned long long value; };
struct constant { struct constant *next; const int value; };
struct short_int { struct short_int *next; short value; };
struct real { struct real *next; double value; };
struct bits { struct bits *next; unsigned value : 3; };
struct byte { struct byte *next; unsigned char value; };
struct small { struct small *next; signed char value; };

struct plain_char { struct plain_char *next; char value; };
struct letter { struct letter *next; Letter value; };
struct mark { struct mark *next; Mark value; };
struct name { struct name *next; char value[20]; };
struct named { struct named *next; Name value; };

struct coloured { struct coloured *next; enum colour value; };
struct suited { struct suited *next; Suit value; };
struct seen { struct seen *next; _Bool value; };
struct flagged { struct flagged *next; Flag value; };

struct word { struct word *next; char *value; };
struct inside { struct inside *next; struct pair value; };
struct inside_typedef { struct inside_typedef *next; Pair value; };

struct overlaid { struct overlaid *next; union either either; };
struct counts { struct counts *next; int counts[3]; };
struct only_next { struct only_next *next; };
typedef struct only_link *Link;
struct only_link { Link next; };

struct both_ways { struct both_ways *prev; struct both_ways *next; Item value; };
struct both_word { struct both_word *prev; struct both_word *next; char *word; };
struct flags_first { _Bool seen; enum colour colour; struct flags_first *next; int count; };
struct flag_or_word { char *word; struct pair pair; struct flag_or_word *next; _Bool seen; };
struct word_first { char *word; struct word_first *next; int count; };
struct pair_first { struct pair pair; struct pair_first *next; int count; };
struct word_then_pair { struct word_then_pair *next; char *word; struct pair pair; };
struct pair_then_word { struct pair_then_word *next; struct pair pair; char *word; };
struct name_then_id { struct name_then_id *next; char name[20]; int id; };
struct id_then_name { struct id_then_name *next; int id; char name[20]; };
struct letter_then_id { struct letter_then_id *next; Letter letter; int id; };
struct wide_first { struct wide_first *next; long double wide; int count; };
struct only_wide { struct only_wide *next; long double wide; };

// Every kind at once, for picking each in the Configure panel.
struct mixed {
    struct mixed *next;
    _Bool seen;
    int counts[3];
    Letter letter;
    union either either;
    Item count;
    struct pair pair;
    char *word;
    char name[20];
};

// Not a list: no pointer to the struct itself, or a union.
struct unlinked { int value; struct item *next; };
struct pong;
struct ping { int value; struct pong *next; };
struct pong { int value; struct ping *next; };
union looped { int value; union looped *next; };

// A tree by its names, whatever its value's type.
struct tree { struct tree *left; struct tree *right; char *word; Item value; };

#define MAKE(type) struct type *type = calloc(1, sizeof(struct type))

int main(void) {
    char text[4] = "cat";
    MAKE(item); item->value = 5;
    MAKE(again); again->value = 6;
    MAKE(fixed); *(int *)&fixed->value = 7;
    MAKE(natural); natural->value = 4000000000u;
    MAKE(long_int); long_int->value = -8;
    MAKE(longest); longest->value = 5000000000ull;
    MAKE(constant); *(int *)&constant->value = 9;
    MAKE(short_int); short_int->value = -10;
    MAKE(real); real->value = 2.5;
    MAKE(bits); bits->value = 3;
    MAKE(byte); byte->value = 65;
    MAKE(small); small->value = 66;
    MAKE(plain_char); plain_char->value = 'A';
    MAKE(letter); letter->value = 'A';
    MAKE(mark); *(char *)&mark->value = 'B';
    MAKE(name); name->value[0] = 'a'; name->value[1] = 'n';
    MAKE(named); named->value[0] = 'b'; named->value[1] = 'o';
    MAKE(coloured); coloured->value = GREEN;
    MAKE(suited); suited->value = HEARTS;
    MAKE(seen); seen->value = 1;
    MAKE(flagged); flagged->value = 1;
    MAKE(word); word->value = text;
    MAKE(inside); inside->value.a = 1;
    MAKE(inside_typedef); inside_typedef->value.a = 1;
    MAKE(overlaid); overlaid->next = overlaid; overlaid->either.whole = 65;
    MAKE(counts); counts->next = counts; counts->counts[0] = 11;
    MAKE(only_next); only_next->next = only_next;
    MAKE(only_link); only_link->next = only_link;
    MAKE(both_ways); both_ways->value = 12;
    MAKE(both_word); both_word->word = text;
    MAKE(flags_first); flags_first->count = 13;
    MAKE(flag_or_word); flag_or_word->word = text; flag_or_word->seen = 1;
    MAKE(word_first); word_first->word = text; word_first->count = 14;
    MAKE(pair_first); pair_first->count = 15;
    MAKE(word_then_pair); word_then_pair->word = text;
    MAKE(pair_then_word); pair_then_word->word = text;
    MAKE(name_then_id); name_then_id->name[0] = 'c'; name_then_id->id = 16;
    MAKE(id_then_name); id_then_name->name[0] = 'd'; id_then_name->id = 17;
    MAKE(letter_then_id); letter_then_id->letter = 'E'; letter_then_id->id = 18;
    MAKE(wide_first); wide_first->wide = 1; wide_first->count = 21;
    MAKE(only_wide); only_wide->wide = 1;
    MAKE(mixed);
    mixed->next = mixed;
    mixed->seen = 1;
    mixed->letter = 'F';
    mixed->count = 19;
    mixed->word = text;
    mixed->name[0] = 'g';
    MAKE(unlinked);
    MAKE(ping);
    MAKE(pong);
    union looped *looped = calloc(1, sizeof(union looped));
    MAKE(tree); tree->value = 20; tree->word = text;
    return 0; // @made
}
