import React, { useState } from 'react';
import SyntaxHighlighter from 'react-syntax-highlighter';
import { github, dark } from 'react-syntax-highlighter/dist/esm/styles/hljs';
import type { TypeDeclaration } from '@/Services/debugger/wasm/debugSection';
import { MotionCollapse } from './MotionCollapse';
import { RoleMenu } from './RoleMenu';
import './typeAnnotation.css';
import { DataStructureType, StructRole } from '../../Types/annotationType';
import { useGlobalStore } from '../../Store/globalStateStore';
import { BinaryTreeNodeAnnotation } from './RoleAnnotation/BinaryTreeNodeAnnotation';
import { ImpossibleRole } from './RoleAnnotation/FieldSelects';
import { LinkedListNodeAnnotation } from './RoleAnnotation/LinkedListNodeAnnotation';
import { annotationFor, roleOf } from './structRoles';
import { useTheme } from '../../Contexts/ThemeContexts';

export type TypeAnnotationProp = {
  typeDeclaration: TypeDeclaration;
};

export const TypeAnnotation: React.FC<TypeAnnotationProp> = ({
  typeDeclaration,
}: TypeAnnotationProp) => {
  const { typeName } = typeDeclaration;
  const annotation = useGlobalStore(
    (state) => state.visualizer.userAnnotation.typeAnnotation[typeName]
  );
  const updateTypeAnnotation = useGlobalStore((state) => state.updateTypeAnnotation);
  const removeTypeAnnotation = useGlobalStore((state) => state.removeTypeAnnotation);
  const [impossible, setImpossible] = useState<{ type: TypeDeclaration; role: StructRole } | null>(
    null
  );
  const isImpossible = annotation === undefined && impossible?.type === typeDeclaration;
  const selectedRole = isImpossible ? impossible.role : roleOf(annotation);
  const { darkMode } = useTheme();

  const selectRole = (role: StructRole) => {
    if (role === selectedRole) return;
    const chosen = annotationFor(typeDeclaration, role);
    if (chosen === null) removeTypeAnnotation(typeName);
    else updateTypeAnnotation(chosen);
    setImpossible(
      chosen === null && role !== StructRole.Empty ? { type: typeDeclaration, role } : null
    );
  };

  return (
    <div style={{ paddingBottom: '8px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between' }}>
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'start' }}>
          <span>
            <SyntaxHighlighter
              language="c"
              style={darkMode ? dark : github}
              className="syntax-highlighter-custom"
            >
              {typeName}
            </SyntaxHighlighter>
          </span>
        </div>

        <RoleMenu
          roles={Object.values(StructRole)}
          selected={selectedRole}
          isMuted={selectedRole === StructRole.Empty}
          onSelect={selectRole}
        />
      </div>

      <MotionCollapse isOpen={selectedRole === StructRole.LinkedList}>
        {annotation?.type === DataStructureType.LinkedList ? (
          <LinkedListNodeAnnotation typeDeclaration={typeDeclaration} annotation={annotation} />
        ) : (
          <ImpossibleRole structure="linked list" />
        )}
      </MotionCollapse>
      <MotionCollapse isOpen={selectedRole === StructRole.BinaryTree}>
        {annotation?.type === DataStructureType.BinaryTree && typeDeclaration.tree ? (
          <BinaryTreeNodeAnnotation options={typeDeclaration.tree} annotation={annotation} />
        ) : (
          <ImpossibleRole structure="binary tree" />
        )}
      </MotionCollapse>
    </div>
  );
};
