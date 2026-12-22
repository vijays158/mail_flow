import { useEffect, useRef } from 'react';
import Icon from '../Icon';
import { cn } from '../../utils/cn';

// Modal built on the native <dialog> element. showModal() gives us, for free:
// a backdrop, focus kept inside the dialog, and closing with the Escape key.
export default function Modal({ open, onClose, title, description, children, footer, size = 'md' }) {
  const ref = useRef(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      onCancel={(e) => {
        e.preventDefault(); // let React state decide when to close
        onClose();
      }}
      onClick={(e) => e.target === ref.current && onClose()} // click on the backdrop
      className={cn(
        'm-auto w-[calc(100%-2rem)] rounded-2xl bg-surface p-0 text-ink-900 shadow-2xl backdrop:bg-ink-900/40',
        size === 'lg' ? 'max-w-2xl' : size === 'sm' ? 'max-w-md' : 'max-w-lg'
      )}
    >
      {open && (
        <div className="flex max-h-[85vh] flex-col">
          <div className="flex items-start justify-between gap-4 border-b border-ink-100 px-6 py-4">
            <div>
              <h2 className="text-lg font-semibold">{title}</h2>
              {description && <p className="mt-0.5 text-sm text-ink-500">{description}</p>}
            </div>
            <button type="button" onClick={onClose} className="rounded-lg p-1 text-ink-500 hover:bg-ink-100" aria-label="Close">
              <Icon name="close" />
            </button>
          </div>
          <div className="overflow-y-auto px-6 py-5">{children}</div>
          {footer && <div className="flex justify-end gap-3 border-t border-ink-100 bg-canvas px-6 py-4">{footer}</div>}
        </div>
      )}
    </dialog>
  );
}
