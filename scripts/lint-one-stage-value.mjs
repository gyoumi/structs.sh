const NULLISH = new Set(['TSUndefinedKeyword', 'TSNullKeyword']);
const STAGE_KEY = /^(stage|status|phase|state)$/i;
const EXHAUSTIVE_DEPS_DISABLE = /\beslint-disable(?:-next-line|-line)?\b[\s\S]*\breact-hooks\/exhaustive-deps\b/;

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

function isStageTypeNode(type) {
  const unwrapped = unwrapType(type);
  if (!unwrapped) return false;
  if (unwrapped.type === 'TSTypeReference') return true;
  if (unwrapped.type === 'TSUnionType') return unwrapped.types.length >= 2 && unwrapped.types.every(isStringLiteralType);
  return false;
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

function returnsBoolean(node) {
  if (node?.type !== 'ArrowFunctionExpression' || node.async) return false;
  if (node.returnType) return isBooleanType(node.returnType);
  return node.expression && isBooleanLiteral(node.body);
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
  return isNullishInit(init.arguments[0]);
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

function scopeOf(node) {
  let scope = node.parent;
  while (scope && !SCOPES.has(scope.type)) scope = scope.parent;
  return scope;
}

export const noExhaustiveDepsDisable = {
  meta: {
    type: 'problem',
    schema: [],
    messages: {
      noExhaustiveDepsDisable:
        'Do not suppress react-hooks/exhaustive-deps; model the lifecycle explicitly with a state machine instead.',
    },
  },
  create(context) {
    return {
      Program() {
        for (const comment of context.sourceCode.getAllComments()) {
          if (EXHAUSTIVE_DEPS_DISABLE.test(comment.value)) {
            context.report({ loc: comment.loc, messageId: 'noExhaustiveDepsDisable' });
          }
        }
      },
    };
  },
};

export default {
  meta: {
    type: 'suggestion',
    docs: {
      description: 'A thing that moves through stages keeps its stage in one value with a named type, not in several booleans that have to agree.',
    },
    messages: {
      looseFlags: '{{names}} are separate boolean flags that have to agree. Give the stage one value with a named type (for example a union of string literals).',
      flatStageWithNullables:
        '{{stage}} is paired with nullable/optional fields ({{fields}}). Move stage-specific fields into a discriminated union keyed on {{stage}} so impossible states cannot be represented.',
      mixedLifecycleHooks:
        '{{names}} are separate lifecycle useState hooks in the same scope. Combine them into one discriminated-union state machine with useReducer or useMachine.',
    },
    schema: [
      {
        type: 'object',
        properties: { checkMultipleNullableStates: { type: 'boolean' } },
        additionalProperties: false,
      },
    ],
  },
  create(context) {
    const { sourceCode } = context;
    const checkMultipleNullableStates = Boolean(context.options[0]?.checkMultipleNullableStates);
    const reportFlags = (node, names) => {
      if (names.length >= 2) context.report({ node, messageId: 'looseFlags', data: { names: names.join(', ') } });
    };
    const checkFlatStage = (node, members, isProperty) => {
      const properties = members.filter(isProperty);
      const stageMember = properties.find(
        (member) => STAGE_KEY.test(keyName(member.key, sourceCode)) && isStageTypeNode(member.typeAnnotation?.typeAnnotation),
      );
      if (!stageMember) return;
      const nullableNames = properties
        .filter((member) => member !== stageMember && isNullableOrOptionalMember(member))
        .map((member) => keyName(member.key, sourceCode));
      if (nullableNames.length >= 2) {
        context.report({
          node,
          messageId: 'flatStageWithNullables',
          data: { stage: keyName(stageMember.key, sourceCode), fields: nullableNames.join(', ') },
        });
      }
    };
    const checkMembers = (node, members, isBoolean, isProperty) => {
      reportFlags(
        node,
        members.filter(isBoolean).map((member) => keyName(member.key, sourceCode)),
      );
      checkFlatStage(node, members, isProperty);
    };
    const checkClass = (node) => checkMembers(node, node.body.body, isBooleanClassProperty, isClassProperty);

    const flagsByScope = new Map();
    const lifecycleByScope = new Map();
    return {
      TSInterfaceDeclaration: (node) => checkMembers(node, node.body.body, isBooleanSignature, isPropertySignature),
      TSTypeLiteral: (node) => checkMembers(node, node.members, isBooleanSignature, isPropertySignature),
      ClassDeclaration: checkClass,
      ClassExpression: checkClass,
      VariableDeclaration(node) {
        if (node.kind !== 'let' && node.kind !== 'const') return;
        const scope = scopeOf(node);
        const flags = flagsByScope.get(scope) ?? [];
        const hooks = lifecycleByScope.get(scope) ?? [];
        for (const declarator of node.declarations) {
          const name = flagName(declarator, node.kind);
          if (name !== undefined) flags.push({ name, declaration: node });
          const hook = lifecycleHookEntry(declarator);
          if (hook !== undefined) hooks.push({ ...hook, declaration: node });
        }
        flagsByScope.set(scope, flags);
        lifecycleByScope.set(scope, hooks);
      },
      'Program:exit'() {
        const reportedLooseScopes = new Set();
        for (const [scope, flags] of flagsByScope.entries()) {
          if (flags.length >= 2) {
            reportFlags(flags[1].declaration, flags.map(({ name }) => name));
            reportedLooseScopes.add(scope);
          }
        }
        for (const [scope, hooks] of lifecycleByScope.entries()) {
          if (reportedLooseScopes.has(scope)) continue;
          const boolCount = hooks.filter(({ kind }) => kind === 'boolean').length;
          const nullCount = hooks.filter(({ kind }) => kind === 'nullable').length;
          if ((boolCount >= 1 && nullCount >= 1) || (checkMultipleNullableStates && nullCount >= 2)) {
            context.report({
              node: hooks[1].declaration,
              messageId: 'mixedLifecycleHooks',
              data: { names: hooks.map(({ name }) => name).join(', ') },
            });
          }
        }
      },
    };
  },
};
