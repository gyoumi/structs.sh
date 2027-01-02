import { useState } from 'react';
import { ChevronDownIcon } from '@radix-ui/react-icons';
import { MotionCollapse } from './MotionCollapse';

/** The chosen role, and a menu of the others. */
export const RoleMenu = <Role extends string>({
  roles,
  selected,
  isMuted,
  onSelect,
}: {
  roles: Role[];
  selected: Role;
  isMuted: boolean;
  onSelect: (role: Role) => void;
}) => {
  const [isOpen, setIsOpen] = useState(false);

  return (
    <div style={{ fontSize: '0.8rem' }}>
      <button
        type="button"
        style={{ color: isMuted ? 'var(--text-secondary)' : 'var(--text-primary)' }}
        onClick={() => setIsOpen(!isOpen)}
      >
        {selected}
        <ChevronDownIcon
          fontWeight="bold"
          style={{
            transform: `rotate(${isOpen ? 180 : 0}deg)`,
            transition: 'transform 0.3s',
            marginRight: '10px',
            scale: '1.35',
          }}
        />
      </button>

      <MotionCollapse isOpen={isOpen}>
        <div style={{ display: 'flex', flexDirection: 'column' }}>
          {roles.map((role) => (
            <button
              key={role}
              type="button"
              onClick={() => {
                onSelect(role);
                setIsOpen(false);
              }}
              style={{
                background: 'var(--bg-primary)',
                border: '1px solid var(--border-color)',
                paddingTop: '3px',
                paddingBottom: '3px',
                paddingRight: '5px',
                paddingLeft: '5px',
                marginLeft: '-5px',
                cursor: 'pointer',
                textAlign: 'left',
                transition: 'background 0.2s',
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.background = 'var(--bg-secondary)';
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.background = 'var(--bg-primary)';
              }}
            >
              {role}
            </button>
          ))}
        </div>
      </MotionCollapse>
    </div>
  );
};
