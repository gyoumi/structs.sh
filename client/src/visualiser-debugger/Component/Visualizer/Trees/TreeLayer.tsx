import { useEffect, useLayoutEffect, useState } from 'react';
import '@fontsource-variable/fredoka';
import { canvasThemes } from '@/visualiser/canvasThemes';
import { useTheme } from '@/visualiser-debugger/Contexts/ThemeContexts';
import { namedCanvasTarget, withCanvasTarget } from '@/visualiser-src/common/canvasTarget';
import { setCanvasTheme } from '@/visualiser-src/common/canvasTheme';
import type { DrawnTrees } from './drawTrees';
import { GraphicalForest } from './GraphicalForest';

const TARGET = namedCanvasTarget('debugger-trees');

/** How many of the page's units one of the shared tree parts' is, so nodes are the size of a list's. */
export const TREE_SCALE = 2;

/** The program's trees, drawn with SVG.js in a group that React leaves alone. */
const TreeLayer = ({ trees }: { trees: DrawnTrees | undefined }) => {
  const { darkMode } = useTheme();
  const [forest] = useState(() => new GraphicalForest());

  useEffect(() => {
    setCanvasTheme(canvasThemes[darkMode ? 'dark' : 'light']);
    withCanvasTarget(TARGET, () => forest.redraw());
  }, [forest, darkMode]);

  useEffect(() => {
    withCanvasTarget(TARGET, () => forest.show(trees));
  }, [forest, trees]);

  // A layout effect is cleaned up while the shapes are still on the page to be measured.
  useLayoutEffect(() => () => forest.finish(), [forest]);

  return (
    <g id={TARGET.canvas.slice(1)} transform={`scale(${TREE_SCALE})`}>
      <defs />
    </g>
  );
};

export default TreeLayer;
