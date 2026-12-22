import { useId } from 'react';
import { cn } from '../../utils/cn';

// Labelled text input with an error message. Works with React Hook Form:
//   <Input label="Email" error={errors.email?.message} {...register('email', rules)} />
// (In React 19, `ref` is a normal prop, so register()'s ref reaches the <input>.)
export default function Input({ label, error, hint, className, id, ...props }) {
  const autoId = useId();
  const inputId = id || autoId;
  const messageId = `${inputId}-message`;

  return (
    <div className={className}>
      {label && (
        <label htmlFor={inputId} className="mb-1.5 block text-sm font-medium text-ink-700">
          {label}
        </label>
      )}
      <input
        id={inputId}
        aria-invalid={error ? 'true' : undefined}
        aria-describedby={error || hint ? messageId : undefined}
        className={cn(
          'block h-10 w-full rounded-lg border bg-surface px-3 text-sm text-ink-900 placeholder:text-ink-500/70',
          'focus:outline-none focus:ring-2',
          error ? 'border-red-400 focus:ring-red-200' : 'border-ink-300 focus:border-brand-500 focus:ring-brand-100'
        )}
        {...props}
      />
      {error ? (
        <p id={messageId} className="mt-1.5 text-sm text-red-600">
          {error}
        </p>
      ) : hint ? (
        <p id={messageId} className="mt-1.5 text-sm text-ink-500">
          {hint}
        </p>
      ) : null}
    </div>
  );
}
