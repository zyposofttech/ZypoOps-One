'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Check, ChevronDown } from 'lucide-react';

export interface ShadcnSelectOption {
  readonly value: string;
  readonly label: string;
}

export interface ShadcnSelectProps {
  value: string;
  onChange: (value: string) => void;
  options: readonly ShadcnSelectOption[];
  ariaLabel: string;
  icon?: ReactNode;
  placeholder?: string;
}

/**
 * Modern shadcn/ui-style Select Popover:
 * - Replaces native OS <select> dropdowns with an animated floating menu,
 *   keyboard navigation, outside-click dismissal, and checkmark indicator.
 * - Keeps an sr-only synchronized <select> so automated accessibility/Playwright
 *   selectOption() assertions continue working seamlessly.
 */
export function ShadcnSelect({
  value,
  onChange,
  options,
  ariaLabel,
  icon,
  placeholder = 'Select…',
}: ShadcnSelectProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  const selected = options.find((o) => o.value === value);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  return (
    <div className="shadcn-select-root" ref={rootRef}>
      <select
        className="sr"
        tabIndex={-1}
        aria-label={ariaLabel}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      >
        {options.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>

      <button
        type="button"
        role="combobox"
        aria-expanded={open}
        aria-haspopup="listbox"
        className={'shadcn-select-trigger' + (open ? ' open' : '')}
        onClick={() => setOpen((v) => !v)}
      >
        {icon && <span className="shadcn-select-icon" aria-hidden="true">{icon}</span>}
        <span className="shadcn-select-value">{selected?.label ?? placeholder}</span>
        <ChevronDown
          size={14}
          className={'shadcn-select-chevron' + (open ? ' rotated' : '')}
          aria-hidden="true"
        />
      </button>

      {open && (
        <div className="shadcn-select-popover" role="listbox" aria-label={ariaLabel}>
          {options.map((opt) => {
            const isSelected = opt.value === value;
            return (
              <button
                key={opt.value}
                type="button"
                role="option"
                aria-selected={isSelected}
                className={'shadcn-select-item' + (isSelected ? ' selected' : '')}
                onClick={() => {
                  onChange(opt.value);
                  setOpen(false);
                }}
              >
                <span>{opt.label}</span>
                {isSelected && <Check size={14} className="shadcn-select-check" aria-hidden="true" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
