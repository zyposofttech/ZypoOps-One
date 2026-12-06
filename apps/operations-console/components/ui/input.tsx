'use client';

import {
  Children,
  isValidElement,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
} from 'react';
import { Check, ChevronDown } from 'lucide-react';

export interface FormFieldProps {
  id: string;
  label: string;
  error?: string;
  inlineError?: boolean;
  hint?: string;
  required?: boolean;
  children: ReactNode;
}

export function FormField({
  id,
  label,
  error,
  inlineError = false,
  hint,
  required,
  children,
}: FormFieldProps) {
  return (
    <div className="form-field">
      <div className="form-label-row">
        <label htmlFor={id}>
          {label}
          {required && <span className="required-mark" aria-hidden="true">*</span>}
        </label>
        {inlineError && error && (
          <span className="field-error-inline" id={`${id}-error`} role="alert">
            {error}
          </span>
        )}
      </div>
      {children}
      {hint && !error && (
        <small className="field-hint" id={`${id}-hint`}>
          {hint}
        </small>
      )}
      {!inlineError && error && (
        <small className="field-error" id={`${id}-error`} role="alert">
          {error}
        </small>
      )}
    </div>
  );
}

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  invalid?: boolean;
}

export function Input({ invalid, className = '', ...props }: InputProps) {
  return (
    <input
      className={['ds-input shadcn-input', invalid ? 'is-invalid' : '', className]
        .filter(Boolean)
        .join(' ')}
      aria-invalid={invalid || undefined}
      {...props}
    />
  );
}

export interface SelectOption {
  value: string;
  label: string;
}

export interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  invalid?: boolean;
  options?: readonly SelectOption[];
  placeholderOption?: string;
}

export function Select({
  invalid,
  options,
  placeholderOption,
  children,
  className = '',
  value,
  defaultValue,
  onChange,
  disabled,
  id,
  name,
  required,
  'aria-label': ariaLabel,
  'aria-describedby': ariaDescribedBy,
  ...rest
}: SelectProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const nativeRef = useRef<HTMLSelectElement>(null);

  const normalizedOptions = useMemo<SelectOption[]>(() => {
    const list: SelectOption[] = [];
    if (placeholderOption) {
      list.push({ value: '', label: placeholderOption });
    }
    if (options) {
      for (const opt of options) {
        list.push({ value: opt.value, label: opt.label });
      }
      return list;
    }
    Children.forEach(children, (child) => {
      if (!isValidElement(child)) return;
      const childProps = child.props as { value?: string; children?: ReactNode };
      const text =
        typeof childProps.children === 'string' ||
        typeof childProps.children === 'number'
          ? String(childProps.children)
          : Array.isArray(childProps.children)
            ? childProps.children.join('')
            : '';
      const optVal = childProps.value !== undefined ? String(childProps.value) : text;
      list.push({ value: optVal, label: text || optVal });
    });
    return list;
  }, [options, placeholderOption, children]);

  const currentValue =
    value !== undefined
      ? String(value)
      : defaultValue !== undefined
        ? String(defaultValue)
        : '';

  const selected = normalizedOptions.find((o) => o.value === currentValue);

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

  function handleSelectOption(nextVal: string) {
    setOpen(false);
    if (nativeRef.current) {
      nativeRef.current.value = nextVal;
    }
    if (onChange) {
      const synthetic = {
        target: { value: nextVal, name: name ?? '' },
        currentTarget: { value: nextVal, name: name ?? '' },
      } as unknown as ChangeEvent<HTMLSelectElement>;
      onChange(synthetic);
    }
  }

  return (
    <div
      className={['shadcn-select-root shadcn-form-select', className]
        .filter(Boolean)
        .join(' ')}
      ref={rootRef}
    >
      {/* Synchronized sr-only native select preserves htmlFor label binding & Playwright selectOption() */}
      <select
        ref={nativeRef}
        id={id}
        name={name}
        required={required}
        disabled={disabled}
        tabIndex={-1}
        className="sr"
        aria-label={ariaLabel}
        aria-describedby={ariaDescribedBy}
        aria-invalid={invalid || undefined}
        value={value}
        defaultValue={defaultValue}
        onChange={onChange}
        {...rest}
      >
        {normalizedOptions.map((opt) => (
          <option key={`${opt.value}-${opt.label}`} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>

      <button
        type="button"
        role="combobox"
        disabled={disabled}
        aria-expanded={open}
        aria-haspopup="listbox"
        aria-invalid={invalid || undefined}
        className={[
          'shadcn-select-trigger shadcn-form-select-trigger',
          open ? 'open' : '',
          invalid ? 'is-invalid' : '',
          !currentValue && placeholderOption ? 'is-placeholder' : '',
        ]
          .filter(Boolean)
          .join(' ')}
        onClick={() => !disabled && setOpen((v) => !v)}
      >
        <span className="shadcn-select-value">
          {selected?.label ?? placeholderOption ?? 'Select an option'}
        </span>
        <ChevronDown
          size={15}
          className={'shadcn-select-chevron' + (open ? ' rotated' : '')}
          aria-hidden="true"
        />
      </button>

      {open && (
        <div
          className="shadcn-select-popover shadcn-form-select-popover"
          role="listbox"
        >
          {normalizedOptions.map((opt) => {
            const isSelected = opt.value === currentValue;
            return (
              <button
                key={`${opt.value}-${opt.label}`}
                type="button"
                role="option"
                aria-selected={isSelected}
                className={'shadcn-select-item' + (isSelected ? ' selected' : '')}
                onClick={() => handleSelectOption(opt.value)}
              >
                <span>{opt.label}</span>
                {isSelected && (
                  <Check size={14} className="shadcn-select-check" aria-hidden="true" />
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

export interface CheckboxProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> {
  label: string;
  description?: string;
}

export function Checkbox({
  label,
  description,
  id,
  className = '',
  ...props
}: CheckboxProps) {
  return (
    <label
      className={['ds-checkbox', className].filter(Boolean).join(' ')}
      htmlFor={id}
    >
      <input type="checkbox" id={id} {...props} />
      <span>
        <strong>{label}</strong>
        {description && <small>{description}</small>}
      </span>
    </label>
  );
}
