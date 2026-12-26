# Test fixtures

Programs from `e2e/programs/`, compiled the way the browser compiles them:
`compileC()` in `client/src/Services/debugger/wasm/clang.ts`, which runs
the pinned `@yowasp/clang` with `-g -O0`. They include DWARF debug info.

To remake them after changing the compiler or its flags, compile each program
with `compileC()` (for example from a throwaway Vitest test) and write the
result here as `<name>.wasm`.

`unused_function.c` isn't from `e2e/programs/`: it's kept here beside its
`unused_function.wasm`, made the same way with `compileC()`. Nothing calls
`never_called`, which comes before the code that runs, so the linker leaves
its code out but keeps its debug info, which gives the function the start
address `0xffffffff`.
