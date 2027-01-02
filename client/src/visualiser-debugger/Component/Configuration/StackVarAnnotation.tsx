import React from 'react';
import styles from '@/styles/Configuration.module.css';
import SyntaxHighlighter from 'react-syntax-highlighter';
import { github, dark } from 'react-syntax-highlighter/dist/esm/styles/hljs';
import { MotionCollapse } from './MotionCollapse';
import { RoleMenu } from './RoleMenu';
import './typeAnnotation.css';
import { StackVariableRole, isPointer, isStackVariableLabelled } from '../../Types/annotationType';
import { MemoryValue } from '../../Types/programState';
import { useFrontendStateStore } from '../../Store/frontendStateStore';
import { useGlobalStore } from '../../Store/globalStateStore';
import { useTheme } from '../../Contexts/ThemeContexts';
import { pointerRole } from './structRoles';

export type StackVariableAnnotationProp = {
  name: string;
  memoryValue: MemoryValue;
};

export const StackVarAnnotation: React.FC<StackVariableAnnotationProp> = ({
  name,
  memoryValue,
}: StackVariableAnnotationProp) => {
  const userAnnotation = useGlobalStore((state) => state.visualizer.userAnnotation);
  const heap = useFrontendStateStore((state) => state.getCurrentStep().programState.heap);
  const updateStackAnnotation = useGlobalStore((state) => state.updateStackAnnotation);
  const { darkMode } = useTheme();
  const labelledRole = pointerRole(memoryValue, heap, userAnnotation);
  const selectedRole = isStackVariableLabelled(userAnnotation.stackAnnotation, name, memoryValue)
    ? labelledRole
    : StackVariableRole.Empty;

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
              {`${memoryValue.typeName} ${name}`}
            </SyntaxHighlighter>
          </span>
        </div>

        <RoleMenu
          roles={[labelledRole, StackVariableRole.Empty]}
          selected={selectedRole}
          isMuted={selectedRole === StackVariableRole.Empty}
          onSelect={(role) =>
            updateStackAnnotation({
              [name]: role === StackVariableRole.Empty ? null : { typeName: memoryValue.typeName },
            })
          }
        />
      </div>

      <MotionCollapse isOpen={selectedRole !== StackVariableRole.Empty}>
        {!isPointer(memoryValue) ? (
          <div className={styles.configuratorField}>
            <span>
              <span className={styles.highlightError}>Error:</span> Local Variable is not a pointer{' '}
              <span className={styles.highlightLinkedList}>
                {labelledRole === StackVariableRole.BinaryTreePointer
                  ? 'binary tree'
                  : 'linked list'}
              </span>{' '}
              annotation can be made.
            </span>
          </div>
        ) : null}
      </MotionCollapse>
    </div>
  );
};
