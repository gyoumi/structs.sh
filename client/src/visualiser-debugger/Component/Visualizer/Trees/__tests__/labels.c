#include <stdlib.h>
#include <string.h>

// One single-node tree per value, of a struct per kind of value, for
// drawTrees' labels (docs/structs-compiler.md, sections 11 and 12). Every node
// is reached from an array in main. The last node of each kind is malloc'd
// and its value never written, so it's unset.

typedef char Letter;

struct letter { char c; struct letter *left, *right; };
struct typed_letter { const Letter c; struct typed_letter *left, *right; };
struct small { signed char c; struct small *left, *right; };
struct byte { unsigned char c; struct byte *left, *right; };
struct number { int n; struct number *left, *right; };
struct big { long long n; struct big *left, *right; };
struct real { double d; struct real *left, *right; };
struct text { char s[16]; struct text *left, *right; };

static const char LETTERS[18] = {
    'a', ' ', '~', '\'', '\\', '"', '\n', '\t', '\a', '\b', '\v', '\f', '\r', 0, 1, 31, 127, -56,
};
static const int NUMBERS[4] = {0, 7, -2147483647 - 1, 2147483647};
static const long long BIGS[3] = {12345678901LL, 123456789012LL, -12345678901LL};
static const double REALS[4] = {2.5, 3.14159265358979, 0.0, -0.0};

int main(void) {
    struct letter *letters[19];
    for (int i = 0; i < 18; i++) {
        letters[i] = calloc(1, sizeof(struct letter));
        letters[i]->c = LETTERS[i];
    }
    letters[18] = malloc(sizeof(struct letter));
    letters[18]->left = NULL;
    letters[18]->right = NULL;
    struct typed_letter *typed[1];
    struct typed_letter q = {'q', NULL, NULL};
    typed[0] = malloc(sizeof(struct typed_letter));
    memcpy(typed[0], &q, sizeof q);
    struct small *smalls[1];
    smalls[0] = calloc(1, sizeof(struct small));
    smalls[0]->c = 'a';
    struct byte *bytes[1];
    bytes[0] = calloc(1, sizeof(struct byte));
    bytes[0]->c = 'a';
    struct number *numbers[5];
    for (int i = 0; i < 4; i++) {
        numbers[i] = calloc(1, sizeof(struct number));
        numbers[i]->n = NUMBERS[i];
    }
    numbers[4] = malloc(sizeof(struct number));
    numbers[4]->left = NULL;
    numbers[4]->right = NULL;
    struct big *bigs[3];
    for (int i = 0; i < 3; i++) {
        bigs[i] = calloc(1, sizeof(struct big));
        bigs[i]->n = BIGS[i];
    }
    struct real *reals[5];
    for (int i = 0; i < 4; i++) {
        reals[i] = calloc(1, sizeof(struct real));
        reals[i]->d = REALS[i];
    }
    reals[4] = malloc(sizeof(struct real));
    reals[4]->left = NULL;
    reals[4]->right = NULL;
    struct text *texts[4];
    texts[0] = calloc(1, sizeof(struct text));
    strcpy(texts[0]->s, "abcdefghi");
    texts[1] = calloc(1, sizeof(struct text));
    strcpy(texts[1]->s, "abcdefghij");
    texts[2] = malloc(sizeof(struct text));
    texts[2]->left = NULL;
    texts[2]->right = NULL;
    texts[3] = malloc(sizeof(struct text));
    texts[3]->s[2] = 'x';
    texts[3]->left = NULL;
    texts[3]->right = NULL;
    return 0; // @labels
}
