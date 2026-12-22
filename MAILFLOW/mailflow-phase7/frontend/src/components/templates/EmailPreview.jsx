import { useState } from 'react';
import Icon from '../Icon';
import { cn } from '../../utils/cn';

// Shows a rendered email like an email client would: envelope details + the HTML body.
// The HTML goes into an <iframe sandbox=""> which blocks scripts, forms and access to our
// page. So even if unsafe HTML ever reached the preview, it could not run.
export default function EmailPreview({ from, preview, loading }) {
  const [device, setDevice] = useState('desktop');

  return (
    <div className="flex h-full flex-col overflow-hidden rounded-xl border border-ink-100 bg-surface shadow-sm">
      <div className="flex items-center justify-between border-b border-ink-100 px-4 py-2.5">
        <span className="flex items-center gap-2 text-sm font-medium">
          Live preview
          {loading && <span className="h-3 w-3 animate-spin rounded-full border-2 border-ink-300 border-t-brand-600" aria-label="Updating preview" />}
        </span>
        <div className="flex rounded-lg bg-ink-100 p-0.5" role="group" aria-label="Preview width">
          {[
            { key: 'desktop', icon: 'desktop', label: 'Desktop width' },
            { key: 'mobile', icon: 'phone', label: 'Mobile width' },
          ].map((d) => (
            <button
              key={d.key}
              type="button"
              aria-label={d.label}
              aria-pressed={device === d.key}
              onClick={() => setDevice(d.key)}
              className={cn('rounded-md p-1.5', device === d.key ? 'bg-surface text-ink-900 shadow-sm' : 'text-ink-500')}
            >
              <Icon name={d.icon} className="h-4 w-4" />
            </button>
          ))}
        </div>
      </div>

      <dl className="space-y-1 border-b border-ink-100 px-4 py-3 text-sm">
        <div className="flex gap-2">
          <dt className="w-16 shrink-0 text-ink-500">From</dt>
          <dd className="truncate">{from}</dd>
        </div>
        <div className="flex gap-2">
          <dt className="w-16 shrink-0 text-ink-500">To</dt>
          <dd className="truncate">{preview?.to ?? '-'}</dd>
        </div>
        <div className="flex gap-2">
          <dt className="w-16 shrink-0 text-ink-500">Subject</dt>
          <dd className="truncate font-medium">{preview?.subject || <span className="font-normal text-ink-500">(no subject)</span>}</dd>
        </div>
      </dl>

      <div className="flex flex-1 justify-center bg-canvas p-3">
        {preview ? (
          <iframe
            title="Email preview"
            sandbox=""
            srcDoc={preview.html}
            className={cn('h-[560px] rounded-lg border border-ink-100 bg-white transition-all', device === 'mobile' ? 'w-[375px]' : 'w-full')}
          />
        ) : (
          <div className="grid h-[560px] w-full place-items-center text-sm text-ink-500">Preview will appear here</div>
        )}
      </div>
    </div>
  );
}
