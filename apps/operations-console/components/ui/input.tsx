'use client';

import type {
  InputHTMLAttributes,
  ReactNode,
  SelectHTMLAttributes,
} from 'react';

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
      className={['ds-input', className].filter(Boolean).join(' ')}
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
  ...props
}: SelectProps) {
  return (
    <select
      className={['ds-select', className].filter(Boolean).join(' ')}
      aria-invalid={invalid || undefined}
      {...props}
    >
      {placeholderOption && <option value="">{placeholderOption}</option>}
      {options
        ? options.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))
        : children}
    </select>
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
    <label className={['ds-checkbox', className].filter(Boolean).join(' ')} htmlFor={id}>
      <input type="checkbox" id={id} {...props} />
      <span>
        <strong>{label}</strong>
        {description && <small>{description}</small>}
      </span>
    </label>
  );
}
