import type { TypeDeclaration } from '@/Services/debugger/wasm/debugSection';
import { LinkedListAnnotation } from '../../../Types/annotationType';
import { useGlobalStore } from '../../../Store/globalStateStore';
import ConfigurationSelect from '../ConfigurationSelect';
import { findLinkedListFieldCandidates } from '../structRoles';
import { FieldRow, FieldSelects } from './FieldSelects';

export const LinkedListNodeAnnotation = ({
  typeDeclaration,
  annotation,
}: {
  typeDeclaration: TypeDeclaration;
  annotation: LinkedListAnnotation;
}) => {
  const updateTypeAnnotation = useGlobalStore((state) => state.updateTypeAnnotation);
  const possible = findLinkedListFieldCandidates(typeDeclaration);
  if (possible === null) return null;

  return (
    <FieldSelects>
      <FieldRow label="Node Data">
        <ConfigurationSelect
          fields={possible.possibleValues}
          selected={annotation.value.name}
          onSelect={(value) => updateTypeAnnotation({ ...annotation, value })}
        />
      </FieldRow>
      <FieldRow label="Next Node">
        <ConfigurationSelect
          fields={possible.possibleNexts}
          selected={annotation.next.name}
          onSelect={(next) => updateTypeAnnotation({ ...annotation, next })}
        />
      </FieldRow>
    </FieldSelects>
  );
};
