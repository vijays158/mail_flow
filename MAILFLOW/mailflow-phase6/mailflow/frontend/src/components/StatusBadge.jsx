import { cn } from '../utils/cn';

const TONES = {
  success: 'bg-emerald-50 text-emerald-700 ring-emerald-600/20',
  warning: 'bg-amber-50 text-amber-700 ring-amber-600/20',
  danger: 'bg-red-50 text-red-700 ring-red-600/20',
  neutral: 'bg-ink-100 text-ink-700 ring-ink-500/20',
  info: 'bg-blue-50 text-blue-700 ring-blue-600/20',
};

// Small coloured pill used for statuses across the app (campaign status, email log status, ...).
export default function StatusBadge({ tone = 'neutral', children }) {
  return (
    <span className={cn('inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset', TONES[tone])}>
      <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden="true" />
      {children}
    </span>
  );
}
