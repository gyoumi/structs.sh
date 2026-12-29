import { listOptions } from '../../compiler/listOptions';
import {
  type DebugSection,
  type DebugType,
  isAnonymousStruct,
  selfLinks,
  type TypeDeclaration,
} from './debugSection';
import { createTypeTable } from './typeTable';

const structOf = (types: DebugType[], index: number | null): DebugType | null => {
  const type = index === null ? null : types[index];
  if (type?.kind === 'typedef' || type?.kind === 'qualified') return structOf(types, type.to);
  return type?.kind === 'struct' ? type : null;
};

/**
 * The named struct types, and typedefs of them, that the program's variables
 * use directly or through pointers, arrays and fields.
 */
export const structDeclarations = (debug: DebugSection): TypeDeclaration[] => {
  const { types } = createTypeTable(debug.types);
  const seen = new Set<number>();
  const declarations: TypeDeclaration[] = [];
  const visit = (index: number | null) => {
    if (index === null || seen.has(index)) return;
    seen.add(index);
    const type = types[index];
    const struct = structOf(types, index);
    const named = type.kind === 'typedef' || (type.kind === 'struct' && !isAnonymousStruct(type));
    if (struct?.kind === 'struct' && named) {
      const links = selfLinks(types, struct).map(({ name }) => name);
      const list = type.kind === 'struct' ? listOptions(types, type) : null;
      declarations.push({
        typeName: type.name,
        fields: struct.fields.map((field) => ({
          name: field.name,
          typeName: types[field.type].name,
        })),
        ...(links.length > 0 && { links }),
        ...(list !== null && { list }),
      });
    }
    if (type.kind === 'pointer' || type.kind === 'typedef' || type.kind === 'qualified') {
      visit(type.to);
    } else if (type.kind === 'array') {
      visit(type.of);
    } else if (type.kind === 'struct') {
      type.fields.forEach((field) => visit(field.type));
    }
  };
  debug.statements.forEach((statement) =>
    statement.variables.forEach((variable) => visit(variable.type))
  );
  return declarations;
};
