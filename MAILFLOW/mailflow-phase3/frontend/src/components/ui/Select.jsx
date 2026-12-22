import { cn } from '../../utils/cn';

export default function Select({ className, children, ...props }) {
  return (
    <select
      className={cn(
        'h-10 rounded-lg border border-ink-300 bg-surface px-3 pr-8 text-sm text-ink-900 focus:border-brand-500 focus:ring-2 focus:ring-brand-100 focus:outline-none',
        className
      )}
      {...props}
    >
      {children}
    </select>
  );
}
