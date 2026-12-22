/// <reference types="vite/client" />

/** The instrumented wasm of a C file without a main, for openSession. */
declare module '*.c?session' {
  const wasm: Uint8Array<ArrayBuffer>;
  export default wasm;
}
