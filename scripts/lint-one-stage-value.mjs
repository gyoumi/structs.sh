const NULLISH = new Set(['TSUndefinedKeyword', 'TSNullKeyword']);
const STAGE_KEY = /^(stage|status|phase|state)$/i;
const UNRESOLVED_STAGE_TYPE = /(?:Stage|Status|Phase)$/i;
const ESLINT_DISABLE_DIRECTIVE = /^\s*eslint-disable(?:-next-line|-line)?(?:\s+([\s\S]*))?$/;
const ESLINT_INLINE_CONFIG = /^\s*eslint\s+([\s\S]*)$/;
const INLINE_RULE_OFF =
  /(?:^|[,{])\s*['"]?(react-hooks\/exhaustive-deps|[^'",\s:]+\/no-exhaustive-deps-disable)['"]?\s*:\s*(?:\[\s*)?(?:['"]?off['"]?|0)(?=\s*(?:[,\]}]|$))/i;
const NO_EXHAUSTIVE_DEPS_MSG =
  'Do not suppress react-hooks/exhaustive-deps (or use a blanket eslint-disable); model the lifecycle explicitly with a state machine instead.';

function disablesExhaustiveDeps(commentValue) {
  const match = ESLINT_DISABLE_DIRECTIVE.exec(commentValue);
  if (match) {
    const rulesPart = (match[1] ?? '').split(/(?:^|\s)--(?:\s|$)/)[0].trim();
    if (!rulesPart) return true;
    return rulesPart.split(',').some((rule) => {
      const name = rule.trim();
      return name === 'react-hooks/exhaustive-deps' || name.endsWith('/no-exhaustive-deps-disable');
    });
  }
  const configMatch = ESLINT_INLINE_CONFIG.exec(commentValue);
  return Boolean(configMatch && INLINE_RULE_OFF.test(configMatch[1]));
}

function unwrapType(type) {
  let current = type;
  while (current?.type === 'TSParenthesizedType') current = current.typeAnnotation;
  return current;
}

function isBooleanTypeNode(type) {
  const unwrapped = unwrapType(type);
  if (!unwrapped) return false;
  if (unwrapped.type === 'TSBooleanKeyword') return true;
  if (unwrapped.type !== 'TSUnionType') return false;
  return (
    unwrapped.types.some((t) => t.type === 'TSBooleanKeyword') &&
    unwrapped.types.every((t) => t.type === 'TSBooleanKeyword' || NULLISH.has(t.type))
  );
}

function isNullableTypeNode(type) {
  const unwrapped = unwrapType(type);
  if (!unwrapped) return false;
  if (NULLISH.has(unwrapped.type)) return true;
  if (unwrapped.type !== 'TSUnionType') return false;
  return unwrapped.types.some((t) => NULLISH.has(unwrapType(t)?.type));
}

function isStringLiteralType(type) {
  const unwrapped = unwrapType(type);
  return unwrapped?.type === 'TSLiteralType' && unwrapped.literal?.type === 'Literal' && typeof unwrapped.literal.value === 'string';
}

function qualifiedNames(typeName) {
  if (typeName?.type === 'Identifier') return [typeName.name];
  if (typeName?.type === 'TSQualifiedName') {
    const left = qualifiedNames(typeName.left);
    return left && typeName.right?.type === 'Identifier' ? [...left, typeName.right.name] : null;
  }
  return null;
}

const tableEntry = (table, name, scope) =>
  table?.enums.has(name) ? { kind: 'enum' } : table?.interfaces.has(name) ? { kind: 'interface' } : table?.aliases.has(name) ? { kind: 'alias', target: table.aliases.get(name), scope } : undefined;

function* scopeChain(scope) {
  for (let cur = scope; cur; cur = enclosingNode(cur, SCOPES)) yield cur;
}

function findNamespaceBlocks(segments, scope, typesByScope) {
  let bodies = [...scopeChain(scope)].map((cur) => typesByScope.get(cur)?.namespaces.get(segments[0])).find(Boolean);
  if (!bodies) return null;
  for (const seg of segments.slice(1, -1)) {
    bodies = bodies.flatMap((body) =>
      body.type === 'TSModuleBlock'
        ? (typesByScope.get(body)?.namespaces.get(seg) ?? [])
        : body.type === 'TSModuleDeclaration' && body.id?.name === seg && body.body ? [body.body] : [],
    );
  }
  return bodies.filter((body) => body.type === 'TSModuleBlock');
}

const isTypeParameterOf = (node, name) => node.typeParameters?.type === 'TSTypeParameterDeclaration' && node.typeParameters.params.some((p) => (p.name?.name ?? p.name) === name);

function resolveReference(ref, scope, typesByScope) {
  const segments = qualifiedNames(ref.typeName) ?? [];
  const name = segments.at(-1);
  for (let cur = ref.parent; segments.length === 1 && cur; cur = cur.parent) if (isTypeParameterOf(cur, name)) return { kind: 'typeParameter' };
  const blocks = segments.length === 1 ? scopeChain(scope) : segments.length > 1 ? findNamespaceBlocks(segments, scope, typesByScope) : [];
  if (blocks === null) return { kind: 'unresolved', name };
  for (const block of blocks) {
    const entry = tableEntry(typesByScope.get(block), name, block);
    if (entry) return entry;
  }
  return { kind: segments.length === 1 ? 'unresolved' : 'unknown', name };
}

function foldType(type, scope, typesByScope, fold, seen = new Set()) {
  const t = unwrapType(type);
  if (t?.type === 'TSUnionType') return fold.union(t.types.map((member) => foldType(member, scope, typesByScope, fold, seen)));
  if (t?.type !== 'TSTypeReference') return fold.leaf(t);
  const ref = resolveReference(t, scope, typesByScope);
  if (ref.kind !== 'alias' || seen.has(ref.target)) return fold[ref.kind] ?? fold.unknown;
  return foldType(ref.target, ref.scope, typesByScope, fold, new Set(seen).add(ref.target));
}

const LITERAL_COUNT = { leaf: (t) => (isStringLiteralType(t) ? 1 : null), union: (counts) => (counts.includes(null) ? null : counts.reduce((a, b) => a + b, 0)), enum: 2, unknown: null };
const NULLABILITY = { leaf: (t) => NULLISH.has(t?.type), union: (each) => (each.includes(true) ? true : each.includes(undefined) ? undefined : false), enum: false, interface: false, unknown: undefined };
const nullableType = (type, scope, typesByScope) => foldType(type, scope, typesByScope, NULLABILITY);

function isStageTypeNode(type, scope, typesByScope) {
  const t = unwrapType(type);
  const ref = t?.type === 'TSTypeReference' ? resolveReference(t, scope, typesByScope) : undefined;
  if (ref?.kind === 'unresolved') return UNRESOLVED_STAGE_TYPE.test(ref.name);
  return (foldType(t, scope, typesByScope, LITERAL_COUNT) ?? 0) >= 2;
}

const isBooleanType = (annotation) => isBooleanTypeNode(annotation?.typeAnnotation);
const isBooleanLiteral = (node) => node?.type === 'Literal' && typeof node.value === 'boolean';
const isNullishInit = (node) => (node?.type === 'Literal' && node.value === null) || (node?.type === 'Identifier' && node.name === 'undefined');
const keyName = (key, sourceCode) => (key.type === 'Identifier' || key.type === 'PrivateIdentifier' ? key.name : key.type === 'Literal' ? String(key.value) : sourceCode.getText(key));
const isPropertySignature = (member) => member.type === 'TSPropertySignature';
const isClassProperty = (member) => member.type === 'PropertyDefinition' || member.type === 'TSAbstractPropertyDefinition';
const isBooleanSignature = (member) => isPropertySignature(member) && isBooleanType(member.typeAnnotation);
const isBooleanClassProperty = (member) => isClassProperty(member) && (member.typeAnnotation ? isBooleanType(member.typeAnnotation) : isBooleanLiteral(member.value));
const isNullableOrOptionalMember = (member) => member.optional === true || (member.typeAnnotation ? isNullableTypeNode(member.typeAnnotation.typeAnnotation) : isClassProperty(member) && isNullishInit(member.value));
const isBooleanDeclarator = (declarator) => declarator.id.type === 'Identifier' && (isBooleanType(declarator.id.typeAnnotation) || isBooleanLiteral(declarator.init));
const BOOLEAN_HOOKS = new Set(['useState', 'useRef']);
const hookName = (callee) => (callee.type === 'Identifier' ? callee.name : callee.type === 'MemberExpression' && !callee.computed && callee.object.type === 'Identifier' && callee.object.name === 'React' ? callee.property.name : undefined);
const isSyncFunction = (node) => (node?.type === 'ArrowFunctionExpression' || node?.type === 'FunctionExpression') && !node.async;
const returnsBoolean = (node) => isSyncFunction(node) && (node.returnType ? isBooleanType(node.returnType) : node.expression && isBooleanLiteral(node.body));
const returnsNullable = (node) =>
  isSyncFunction(node) && (node.returnType ? isNullableTypeNode(node.returnType.typeAnnotation) : node.body?.type !== 'BlockStatement' ? isNullishInit(node.body) : node.body.body.some((stmt) => stmt.type === 'ReturnStatement' && isNullishInit(stmt.argument)));

function isBooleanHookCall(init) {
  if (init?.type !== 'CallExpression' || !BOOLEAN_HOOKS.has(hookName(init.callee))) return false;
  const typeArgument = (init.typeArguments ?? init.typeParameters)?.params[0];
  if (typeArgument) return isBooleanTypeNode(typeArgument);
  const [initial] = init.arguments;
  return isBooleanLiteral(initial) || (hookName(init.callee) === 'useState' && returnsBoolean(initial));
}

function isNullableUseStateCall(init, scope, typesByScope) {
  if (init?.type !== 'CallExpression' || hookName(init.callee) !== 'useState') return false;
  if (isBooleanHookCall(init)) return false;
  const typeArgument = (init.typeArguments ?? init.typeParameters)?.params[0];
  const declared = typeArgument ? nullableType(typeArgument, scope, typesByScope) : undefined;
  if (declared !== undefined) return declared;
  const [initial] = init.arguments;
  return isNullishInit(initial) || returnsNullable(initial);
}

function hookBindingName(declarator, allowArrayPattern) {
  const { id } = declarator;
  if (id.type === 'Identifier') return id.name;
  if (allowArrayPattern && id.type === 'ArrayPattern' && id.elements[0]?.type === 'Identifier') return id.elements[0].name;
  return undefined;
}

function booleanHookFlagName(declarator) {
  if (!isBooleanHookCall(declarator.init)) return undefined;
  return hookBindingName(declarator, hookName(declarator.init.callee) === 'useState');
}

function lifecycleHookEntry(declarator, scope, typesByScope) {
  if (declarator.init?.type !== 'CallExpression' || hookName(declarator.init.callee) !== 'useState') return undefined;
  const name = hookBindingName(declarator, true);
  if (name === undefined) return undefined;
  if (isBooleanHookCall(declarator.init)) return { name, kind: 'boolean' };
  if (isNullableUseStateCall(declarator.init, scope, typesByScope)) return { name, kind: 'nullable' };
  return undefined;
}

function flagName(declarator, kind) {
  if (kind === 'let' && isBooleanDeclarator(declarator)) return declarator.id.name;
  return booleanHookFlagName(declarator);
}

const SCOPES = new Set(['Program', 'BlockStatement', 'StaticBlock', 'SwitchStatement', 'ForStatement', 'ForInStatement', 'ForOfStatement', 'TSModuleBlock']);
const FUNCTION_SCOPES = new Set(['Program', 'FunctionDeclaration', 'FunctionExpression', 'ArrowFunctionExpression']);

function enclosingNode(node, types) {
  let scope = node.parent;
  while (scope && !types.has(scope.type)) scope = scope.parent;
  return scope;
}

export const noExhaustiveDepsDisable = {
  meta: { type: 'problem', schema: [], messages: { noExhaustiveDepsDisable: NO_EXHAUSTIVE_DEPS_MSG } },
  create(context) {
    return {
      Program() {
        for (const comment of context.sourceCode.getAllComments()) {
          if (disablesExhaustiveDeps(comment.value)) context.report({ loc: comment.loc, messageId: 'noExhaustiveDepsDisable' });
        }
      },
    };
  },
};

export default {
  meta: {
    type: 'suggestion',
    docs: { description: 'A thing that moves through stages keeps its stage in one value with a named type, not in several booleans that have to agree.' },
    messages: {
      looseFlags: '{{names}} are separate boolean flags that have to agree. Give the stage one value with a named type (for example a union of string literals).',
      flatStageWithNullables: '{{stage}} is paired with nullable/optional fields ({{fields}}). Move stage-specific fields into a discriminated union keyed on {{stage}} so impossible states cannot be represented.',
      mixedLifecycleHooks: '{{names}} are separate lifecycle useState hooks in the same scope. Combine them into one discriminated-union state machine with useReducer or useMachine.',
    },
    schema: [{ type: 'object', properties: { checkMultipleNullableStates: { type: 'boolean' } }, additionalProperties: false }],
  },
  create(context) {
    const { sourceCode } = context;
    const checkMultipleNullableStates = Boolean(context.options[0]?.checkMultipleNullableStates);
    const reportFlags = (node, names) => {
      if (names.length >= 2) context.report({ node, messageId: 'looseFlags', data: { names: names.join(', ') } });
    };
    const typesByScope = new Map();
    const scopeTable = (node) => {
      const scope = enclosingNode(node, SCOPES);
      let table = typesByScope.get(scope);
      if (!table) typesByScope.set(scope, (table = { aliases: new Map(), enums: new Set(), interfaces: new Set(), namespaces: new Map() }));
      return table;
    };
    const flatStageCandidates = [];
    const checkFlatStage = ({ node, members, isProperty }) => {
      const properties = members.filter(isProperty);
      const scope = enclosingNode(node, SCOPES);
      const stageMember = properties.find(
        (member) => STAGE_KEY.test(keyName(member.key, sourceCode)) && isStageTypeNode(member.typeAnnotation?.typeAnnotation, scope, typesByScope),
      );
      if (!stageMember) return;
      const nullableNames = properties
        .filter((member) => member !== stageMember && isNullableOrOptionalMember(member))
        .map((member) => keyName(member.key, sourceCode));
      if (nullableNames.length >= 2) {
        context.report({ node, messageId: 'flatStageWithNullables', data: { stage: keyName(stageMember.key, sourceCode), fields: nullableNames.join(', ') } });
      }
    };
    const checkMembers = (node, members, isBoolean, isProperty) => {
      reportFlags(node, members.filter(isBoolean).map((member) => keyName(member.key, sourceCode)));
      flatStageCandidates.push({ node, members, isProperty });
    };
    const checkClass = (node) => checkMembers(node, node.body.body, isBooleanClassProperty, isClassProperty);
    const flagsByScope = new Map();
    const lifecycleByFunction = new Map();
    return {
      TSTypeAliasDeclaration: (node) => scopeTable(node).aliases.set(node.id.name, node.typeAnnotation),
      TSEnumDeclaration: (node) => scopeTable(node).enums.add(node.id.name),
      TSModuleDeclaration(node) {
        if (node.id?.type !== 'Identifier' || !node.body) return;
        const { namespaces } = scopeTable(node);
        const bodies = namespaces.get(node.id.name) ?? [];
        bodies.push(node.body);
        namespaces.set(node.id.name, bodies);
      },
      TSInterfaceDeclaration(node) {
        scopeTable(node).interfaces.add(node.id.name);
        checkMembers(node, node.body.body, isBooleanSignature, isPropertySignature);
      },
      TSTypeLiteral: (node) => checkMembers(node, node.members, isBooleanSignature, isPropertySignature),
      ClassDeclaration: checkClass,
      ClassExpression: checkClass,
      VariableDeclaration(node) {
        if (node.kind !== 'let' && node.kind !== 'const') return;
        const scope = enclosingNode(node, SCOPES);
        const fnScope = enclosingNode(node, FUNCTION_SCOPES);
        const flags = flagsByScope.get(scope) ?? [];
        const hooks = lifecycleByFunction.get(fnScope) ?? [];
        for (const declarator of node.declarations) {
          const name = flagName(declarator, node.kind);
          if (name !== undefined) flags.push({ name, declaration: node });
          hooks.push({ declarator, declaration: node, scope });
        }
        flagsByScope.set(scope, flags);
        lifecycleByFunction.set(fnScope, hooks);
      },
      'Program:exit'() {
        for (const candidate of flatStageCandidates) checkFlatStage(candidate);
        const reportedLooseScopes = new Set();
        for (const [scope, flags] of flagsByScope.entries()) {
          if (flags.length >= 2) {
            reportFlags(flags[1].declaration, flags.map(({ name }) => name));
            reportedLooseScopes.add(scope);
          }
        }
        for (const [fnScope, declared] of lifecycleByFunction.entries()) {
          if (reportedLooseScopes.has(fnScope) || (fnScope?.body && reportedLooseScopes.has(fnScope.body))) continue;
          const hooks = declared.map(({ declarator, declaration, scope }) => ({ ...lifecycleHookEntry(declarator, scope, typesByScope), declaration })).filter(({ kind }) => kind);
          const boolCount = hooks.filter(({ kind }) => kind === 'boolean').length;
          const nullCount = hooks.filter(({ kind }) => kind === 'nullable').length;
          if ((boolCount >= 1 && nullCount >= 1) || (checkMultipleNullableStates && nullCount >= 2)) {
            context.report({ node: hooks[1].declaration, messageId: 'mixedLifecycleHooks', data: { names: hooks.map(({ name }) => name).join(', ') } });
          }
        }
      },
    };
  },
};
