import styles from '@/styles/Configuration.module.css';
import Select from '@/components/Select';
import { SelectItem } from '@/components/Select/Select';
import { Name } from '../../Types/programState';

type Field = { typeName: string; name: Name };

const ConfigurationSelect = <T extends Field>({
  fields,
  selected,
  onSelect,
}: {
  fields: T[];
  selected: Name;
  onSelect: (field: T) => void;
}) => (
  <Select
    value={selected}
    onValueChange={(name: string) => {
      const field = fields.find((each) => each.name === name);
      if (field) onSelect(field);
    }}
    placeholder="Select annotation..."
    triggerClassName={styles.monospaceFont}
  >
    {fields.map((field) => (
      <SelectItem className={styles.monospaceFont} value={field.name} key={field.name}>
        {field.typeName} {field.name}
      </SelectItem>
    ))}
  </Select>
);

export default ConfigurationSelect;
