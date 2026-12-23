import { UserAnnotation } from '../../../Types/annotationType';
import { FrontendState, INITIAL_GRAPH } from '../../../Types/frontendType';
import { ProgramState } from '../../../Types/programState';
import { drawTrees } from '../Trees/drawTrees';
import { LinkedListParser } from './linkedListParser';
import { Parser } from './parser';

/** A program's linked lists, with its trees beside them. */
export class ProgramParser implements Parser {
  private readonly lists = new LinkedListParser();

  parseState(programState: ProgramState, annotation: UserAnnotation): FrontendState | undefined {
    const lists = this.lists.parseState(programState, annotation);
    const trees = drawTrees(programState, annotation);
    return trees === undefined ? lists : { ...(lists ?? INITIAL_GRAPH), trees };
  }
}
