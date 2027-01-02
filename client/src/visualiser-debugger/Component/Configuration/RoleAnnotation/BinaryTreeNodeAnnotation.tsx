import type { TreeField, TreeOptions } from '@/Services/debugger/wasm/debugSection';
import { BinaryTreeAnnotation } from '../../../Types/annotationType';
import { useGlobalStore } from '../../../Store/globalStateStore';
import ConfigurationSelect from '../ConfigurationSelect';
import { FieldRow, FieldSelects } from './FieldSelects';

const withChild = (
  annotation: BinaryTreeAnnotation,
  side: 'left' | 'right',
  field: TreeField
): BinaryTreeAnnotation => {
  const other = side === 'left' ? 'right' : 'left';
  const swaps = annotation[other].name === field.name;
  return {
    ...annotation,
    [side]: field,
    [other]: swaps ? annotation[side] : annotation[other],
  };
};

export const BinaryTreeNodeAnnotation = ({
  options,
  annotation,
}: {
  options: TreeOptions;
  annotation: BinaryTreeAnnotation;
}) => {
  const updateTypeAnnotation = useGlobalStore((state) => state.updateTypeAnnotation);

  return (
    <FieldSelects>
      <FieldRow label="Node Data">
        <ConfigurationSelect
          fields={options.values}
          selected={annotation.value.name}
          onSelect={(value) => updateTypeAnnotation({ ...annotation, value })}
        />
      </FieldRow>
      <FieldRow label="Left Child">
        <ConfigurationSelect
          fields={options.links}
          selected={annotation.left.name}
          onSelect={(field) => updateTypeAnnotation(withChild(annotation, 'left', field))}
        />
      </FieldRow>
      <FieldRow label="Right Child">
        <ConfigurationSelect
          fields={options.links}
          selected={annotation.right.name}
          onSelect={(field) => updateTypeAnnotation(withChild(annotation, 'right', field))}
        />
      </FieldRow>
    </FieldSelects>
  );
};
