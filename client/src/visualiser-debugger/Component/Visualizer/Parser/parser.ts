import { UserAnnotation } from '../../../Types/annotationType';
import { ProgramState } from '../../../Types/programState';
import { FrontendState } from '../../../Types/frontendType';
import type { PlacesBefore } from '../Lists/drawLists';

export interface Parser {
  parseState: (
    programState: ProgramState,
    annotation: UserAnnotation,
    previousLists?: PlacesBefore
  ) => FrontendState | undefined;
}

/**
 * TODO: Implement
 */
export function parseUserDefinedDataStructure() {
  return undefined;
}
