const NULLISH = new Set(['TSUndefinedKeyword', 'TSNullKeyword']);
const STAGE_KEY = /^(stage|status|phase|state)$/i;
const UNRESOLVED_STAGE_TYPE = /(?:Stage|Status|Phase)$/i;
const ESLINT_DISABLE_DIRECTIVE = /^\s*eslint-disable(?:-next-line|-line)?(?:\s+([\s\S]*))?$/;
const NO_EXHAUSTIVE_DEPS_MSG =
  'Do not suppress react-hooks/exhaustive-deps (or use a blanket eslint-disable); model the lifecycle explicitly with a state machine instead.';

function disablesExhaustiveDeps(commentValue) {
  const match = ESLINT_DISABLE_DIRECTIVE.exec(commentValue);
  if (!match) return false;
  const rulesPart = (match[1] ?? '').split(/(?:^|\s)--(?:\s|$)/)[0].trim();
  if (!rulesPart) return true;
  return rulesPart.split(',').some((rule) => {
    const name = rule.trim();
    return name === 'react-hooks/exhaustive-deps' || name.endsWith('/no-exhaustive-deps-disable');
  });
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

function typeRefName(typeName) {
  if (typeName?.type === 'Identifier') return typeName.name;
  if (typeName?.type === 'TSQualifiedName') return typeName.right?.name;
  return undefined;
}

function isStageTypeNode(type, scope, typesByScope, seen = new Set()) {
  const unwrapped = unwrapType(type);
  if (!unwrapped) return false;
  if (unwrapped.type === 'TSUnionType') return unwrapped.types.length >= 2 && unwrapped.types.every(isStringLiteralType);
  if (unwrapped.type !== 'TSTypeReference') return false;
  const name = typeRefName(unwrapped.typeName);
  if (!name) return false;
  for (let cur = scope; cur; cur = enclosingNode(cur, SCOPES)) {
    const table = typesByScope.get(cur);
    if (table?.enums.has(name)) return true;
    if (table?.interfaces.has(name)) return false;
    if (table?.aliases.has(name)) {
      const target = table.aliases.get(name);
      if (seen.has(target)) return false;
      seen.add(target);
      return isStageTypeNode(target, cur, typesByScope, seen);
    }
  }
  return UNRESOLVED_STAGE_TYPE.test(name);
}

const isBooleanType = (annotation) => isBooleanTypeNode(annotation?.typeAnnotation);

const isBooleanLiteral = (node) => node?.type === 'Literal' && typeof node.value === 'boolean';

const isNullishInit = (node) =>
  (node?.type === 'Literal' && node.value === null) || (node?.type === 'Identifier' && node.name === 'undefined');

function keyName(key, sourceCode) {
  if (key.type === 'Identifier' || key.type === 'PrivateIdentifier') return key.name;
  if (key.type === 'Literal') return String(key.value);
  return sourceCode.getText(key);
}

const isPropertySignature = (member) => member.type === 'TSPropertySignature';
const isClassProperty = (member) => member.type === 'PropertyDefinition' || member.type === 'TSAbstractPropertyDefinition';

const isBooleanSignature = (member) => isPropertySignature(member) && isBooleanType(member.typeAnnotation);

function isBooleanClassProperty(member) {
  if (!isClassProperty(member)) return false;
  return member.typeAnnotation ? isBooleanType(member.typeAnnotation) : isBooleanLiteral(member.value);
}

function isNullableOrOptionalMember(member) {
  if (member.optional === true) return true;
  if (member.typeAnnotation) return isNullableTypeNode(member.typeAnnotation.typeAnnotation);
  return isClassProperty(member) && isNullishInit(member.value);
}

const isBooleanDeclarator = (declarator) =>
  declarator.id.type === 'Identifier' && (isBooleanType(declarator.id.typeAnnotation) || isBooleanLiteral(declarator.init));

const BOOLEAN_HOOKS = new Set(['useState', 'useRef']);

function hookName(callee) {
  if (callee.type === 'Identifier') return callee.name;
  if (callee.type === 'MemberExpression' && !callee.computed && callee.object.type === 'Identifier' && callee.object.name === 'React') return callee.property.name;
  return undefined;
}

function isSyncFunction(node) {
  return (node?.type === 'ArrowFunctionExpression' || node?.type === 'FunctionExpression') && !node.async;
}

function returnsBoolean(node) {
  if (!isSyncFunction(node)) return false;
  if (node.returnType) return isBooleanType(node.returnType);
  return node.expression && isBooleanLiteral(node.body);
}

function returnsNullable(node) {
  if (!isSyncFunction(node)) return false;
  if (node.returnType) return isNullableTypeNode(node.returnType.typeAnnotation);
  if (node.body?.type !== 'BlockStatement') return isNullishInit(node.body);
  return node.body.body.some((stmt) => stmt.type === 'ReturnStatement' && isNullishInit(stmt.argument));
}

function isBooleanHookCall(init) {
  if (init?.type !== 'CallExpression' || !BOOLEAN_HOOKS.has(hookName(init.callee))) return false;
  const typeArgument = (init.typeArguments ?? init.typeParameters)?.params[0];
  if (typeArgument) return isBooleanTypeNode(typeArgument);
  const [initial] = init.arguments;
  return isBooleanLiteral(initial) || (hookName(init.callee) === 'useState' && returnsBoolean(initial));
}

function isNullableUseStateCall(init) {
  if (init?.type !== 'CallExpression' || hookName(init.callee) !== 'useState') return false;
  if (isBooleanHookCall(init)) return false;
  const typeArgument = (init.typeArguments ?? init.typeParameters)?.params[0];
  if (typeArgument) {
    const unwrapped = unwrapType(typeArgument);
    return unwrapped?.type === 'TSUnionType' && unwrapped.types.some((t) => NULLISH.has(unwrapType(t)?.type));
  }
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

function lifecycleHookEntry(declarator) {
  if (declarator.init?.type !== 'CallExpression' || hookName(declarator.init.callee) !== 'useState') return undefined;
  const name = hookBindingName(declarator, true);
  if (name === undefined) return undefined;
  if (isBooleanHookCall(declarator.init)) return { name, kind: 'boolean' };
  if (isNullableUseStateCall(declarator.init)) return { name, kind: 'nullable' };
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
      if (!table) typesByScope.set(scope, (table = { aliases: new Map(), enums: new Set(), interfaces: new Set() }));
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
          const hook = lifecycleHookEntry(declarator);
          if (hook !== undefined) hooks.push({ ...hook, declaration: node });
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
        for (const [fnScope, hooks] of lifecycleByFunction.entries()) {
          if (reportedLooseScopes.has(fnScope) || (fnScope?.body && reportedLooseScopes.has(fnScope.body))) continue;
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
