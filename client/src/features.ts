// Local development and the regular test suite include the game. Release
// images set this explicitly, independently of the shared wasm engine.
export const crumbsEnabled = (import.meta.env.VITE_CRUMBS_ENABLED ?? 'true') === 'true';
// Downloads the compiler while the page is idle. Staging turns it on.
export const prefetchCompilerEnabled = import.meta.env.VITE_PREFETCH_COMPILER === 'true';
