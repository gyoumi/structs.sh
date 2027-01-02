import { UserAnnotation } from '../../../Types/annotationType';
import { FrontendState } from '../../../Types/frontendType';
import { ProgramState } from '../../../Types/programState';
import { drawLists, type PlacesBefore } from '../Lists/drawLists';
import { drawTrees } from '../Trees/drawTrees';
import { Parser } from './parser';

/** A program's linked lists, with its trees beside them. */
export class ProgramParser implements Parser {
  parseState(
    programState: ProgramState,
    annotation: UserAnnotation,
    previousLists?: PlacesBefore
  ): FrontendState | undefined {
    const trees = drawTrees(programState, annotation);
    const lists = drawLists(programState, annotation, previousLists);
    if (trees === undefined && lists === undefined) return undefined;
    return {
      ...(trees !== undefined ? { trees } : {}),
      ...(lists !== undefined ? { lists } : {}),
    };
  }
}
