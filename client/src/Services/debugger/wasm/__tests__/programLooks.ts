/** A line where a program prints its variables. */
export type Look = {
  function: string;
  /**
   * Every variable the debugger should show there, and whether it's set by then. Call it once the
   * program is written, as the debugger also shows the ones that are declared further down.
   */
  isSet: () => Record<string, boolean>;
};

export const lookAt = (functionName: string, blocks: string[][]): Look => {
  const declaredSoFar = blocks.map((names) => names.length);
  return {
    function: functionName,
    isSet: () => {
      const isSet: Record<string, boolean> = {};
      // An inner variable hides an outer one, even before it's declared.
      blocks.forEach((names, block) =>
        names.forEach((name, i) => {
          isSet[name] ??= i < declaredSoFar[block];
        })
      );
      return isSet;
    },
  };
};
