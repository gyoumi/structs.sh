import { useEffect, useLayoutEffect, useState } from 'react';
import '@fontsource-variable/fredoka';
import { canvasThemes } from '@/visualiser/canvasThemes';
import { useTheme } from '@/visualiser-debugger/Contexts/ThemeContexts';
import { namedCanvasTarget, withCanvasTarget } from '@/visualiser-src/common/canvasTarget';
import { setCanvasTheme } from '@/visualiser-src/common/canvasTheme';
import type { DrawnLists } from './drawLists';
import { GraphicalLists } from './GraphicalLists';

const TARGET = namedCanvasTarget('debugger-lists');

/** How many of the page's units one of the shared list parts' is, matching `TREE_SCALE`. */
export const LIST_SCALE = 2;

/** The program's linked lists, drawn with SVG.js in a group that React leaves alone. */
const ListLayer = ({ lists }: { lists: DrawnLists | undefined }) => {
  const { darkMode } = useTheme();
  const [drawn] = useState(() => new GraphicalLists());

  useEffect(() => {
    setCanvasTheme(canvasThemes[darkMode ? 'dark' : 'light']);
    withCanvasTarget(TARGET, () => drawn.redraw());
  }, [drawn, darkMode]);

  useEffect(() => {
    withCanvasTarget(TARGET, () => drawn.show(lists));
  }, [drawn, lists]);

  // A layout effect is cleaned up while the shapes are still on the page to be measured.
  useLayoutEffect(() => () => drawn.finish(), [drawn]);

  return (
    <g id={TARGET.canvas.slice(1)} transform={`scale(${LIST_SCALE})`}>
      <defs />
    </g>
  );
};

export default ListLayer;
