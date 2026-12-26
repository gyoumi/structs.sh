/// <reference types="vite/client" />

declare module 'virtual:compiler-files' {
  /** The final URLs of the compiler's two large files. */
  const urls: string[];
  export default urls;
}
