import type { DrawnLists } from '../Component/Visualizer/Lists/drawLists';
import type { DrawnTrees } from '../Component/Visualizer/Trees/drawTrees';

export type FrontendState = {
  /** Left out when no struct is a tree. */
  trees?: DrawnTrees;
  /** Left out when no struct is a list. */
  lists?: DrawnLists;
};

export const INITIAL_GRAPH: FrontendState = {};
