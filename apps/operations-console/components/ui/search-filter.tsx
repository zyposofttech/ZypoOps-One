'use client';

import type { ReactNode } from 'react';
import { Search } from 'lucide-react';

export interface SearchFieldProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  ariaLabel: string;
  large?: boolean;
  autoFocus?: boolean;
}

export function SearchField({
  value,
  onChange,
  placeholder = 'Search…',
  ariaLabel,
  large = false,
  autoFocus = false,
}: SearchFieldProps) {
  return (
    <label className={'search-field' + (large ? ' large' : '')}>
      <Search size={large ? 18 : 16} aria-hidden="true" />
      <input
        type="search"
        autoFocus={autoFocus}
        aria-label={ariaLabel}
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  );
}

export function FilterBar({ children }: { children: ReactNode }) {
  return <div className="toolbar">{children}</div>;
}
