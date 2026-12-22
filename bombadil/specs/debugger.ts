// Checkpoint 2a.1 spec for the debugger (/debugger): the shared defaults and
// geometry checks, the compiler download, every compile settling the way its
// program should (a session, or clang's error for compile_error.c), a
// superseded compile never showing its result, and guided actions that open
// files, compile and interrupt compiles.
//
//   node bombadil/run.mjs --spec bombadil/specs/debugger.ts \
//     --path /debugger --allow-path "/debugger*"
export {
  noHttpErrorCodes,
  noUncaughtExceptions,
  noUnhandledPromiseRejections,
  noConsoleErrors,
  noInvalidSvgGeometry,
  noHorizontalOverflow,
} from '../shared/defaults.ts';

export { debuggerActions } from '../debugger/debuggerActions.ts';

export {
  debuggerLoads,
  compilerFinishesLoading,
  debuggerControlsConsistent,
  compilingPageReset,
  compileOutcomeExpected,
  sessionCommandMatchesProgram,
  sessionCommandPrinted,
  compileSettles,
  noEngineFailure,
  tourDismissed,
} from '../debugger/debuggerProperties.ts';
