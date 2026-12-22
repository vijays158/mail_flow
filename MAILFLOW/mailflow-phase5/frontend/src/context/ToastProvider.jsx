import { useCallback, useMemo, useRef, useState } from 'react';
import { cn } from '../utils/cn';
import { ToastContext } from './ToastContext';

const STYLES = {
  success: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  error: 'border-red-200 bg-red-50 text-red-800',
  info: 'border-ink-300 bg-surface text-ink-900',
};

// Small notification system: any component can call toast.success('Saved').
// Toasts disappear after 4 seconds, or when clicked.
export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const nextId = useRef(1);

  const dismiss = useCallback((id) => setToasts((list) => list.filter((t) => t.id !== id)), []);

  const show = useCallback(
    (type, message) => {
      const id = nextId.current++;
      setToasts((list) => [...list.slice(-3), { id, type, message }]);
      setTimeout(() => dismiss(id), 4000);
    },
    [dismiss]
  );

  const toast = useMemo(
    () => ({
      success: (msg) => show('success', msg),
      error: (msg) => show('error', msg),
      info: (msg) => show('info', msg),
    }),
    [show]
  );

  return (
    <ToastContext value={toast}>
      {children}
      <div aria-live="polite" className="pointer-events-none fixed right-4 bottom-4 z-50 flex w-full max-w-sm flex-col gap-2">
        {toasts.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => dismiss(t.id)}
            className={cn('pointer-events-auto rounded-lg border px-4 py-3 text-left text-sm shadow-lg', STYLES[t.type])}
          >
            {t.message}
          </button>
        ))}
      </div>
    </ToastContext>
  );
}
