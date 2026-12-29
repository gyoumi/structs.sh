# Test fixtures

Programs compiled the way the browser compiles them: `compileC()` in
`client/src/Services/debugger/wasm/clang.ts`, which runs the pinned
`@yowasp/clang` with `-g -O0`. They include DWARF debug info.

| Fixture | Compiled from |
|---|---|
| `hello.wasm`, `functions.wasm`, `linked_list.wasm`, `bst.wasm`, `tree_and_list.wasm` | The program of the same name in `e2e/programs/` |
| `tree_typedef.wasm` | `tree_typedef.c` here: a tree node struct used through a typedef, with fields named unlike the annotation's parts |
| `list_typedef.wasm` | `list_typedef.c` here: a list node struct used through a typedef, with fields named unlike the annotation's parts |
| `unnamed_structs.wasm` | `unnamed_structs.c` here: two typedefs of structs with no name, `Node` (a list node with `void *next`) and `Leaf` (a tree node with `void *left` and `void *right`), each used by a variable so clang keeps it |
| `unused_typedefs.wasm` | `unused_typedefs.c` here: `Node`, a typedef of `struct node`, and `Tree`, a typedef of `struct tnode`, each used only in a `sizeof`, so clang leaves both typedefs out of the debug info |
| `writes.wasm` | `writes.c` here: stores of 1, 2, 4 and 8 bytes, a struct copied with `memory.copy`, and `calloc`, `memset`, `strcpy`, `scanf` and `fread` from the C library |

To remake them after changing the compiler or its flags, compile each program
with `compileC()` (for example from a throwaway Vitest test) and write the
result here as `<name>.wasm`.

`tests/visual.rs` pairs `bst.wasm` and `tree_typedef.wasm` with many source
strings, and `tests/visual_list.rs` does the same with `linked_list.wasm`,
`list_typedef.wasm` and `tree_and_list.wasm`. The instrumenter checks a `//@structs` annotation's struct and field
names against the wasm's debug info, and everything else against the source
text, so a source only has to match the wasm in its struct and field names.

`unused_function.c`, `by_value.c`, `variable_length.c` and `static_local.c`
aren't from `e2e/programs/`: they're kept here beside their `.wasm` files, made
the same way with `compileC()`.

`by_value.c` passes a struct to a function and returns one from another. Its
tests rely on `compileC()`'s `-fno-elide-constructors`; the others were compiled
before that flag was added.

In `unused_function.c`, nothing calls
`never_called`, which comes before the code that runs, so the linker leaves
its code out but keeps its debug info, which gives the function the start
address `0xffffffff`.

`variable_length.c` declares an array whose length is only known as it runs.

`static_local.c` has a function with a `static` variable.
