import Icon from '../Icon';

// "Showing 21-40 of 134" with previous/next buttons. `meta` comes straight from the API.
export default function Pagination({ meta, onPageChange, disabled }) {
  if (!meta || meta.total === 0) return null;
  const from = (meta.page - 1) * meta.limit + 1;
  const to = Math.min(meta.page * meta.limit, meta.total);

  return (
    <div className="flex items-center justify-between border-t border-ink-100 px-4 py-3 text-sm text-ink-500">
      <p>
        Showing <span className="font-medium text-ink-900">{from}</span>-<span className="font-medium text-ink-900">{to}</span> of{' '}
        <span className="font-medium text-ink-900">{meta.total.toLocaleString()}</span>
      </p>
      <div className="flex items-center gap-2">
        <span className="hidden sm:inline">
          Page {meta.page} of {meta.totalPages}
        </span>
        <PageButton label="Previous page" icon="chevronLeft" disabled={disabled || meta.page <= 1} onClick={() => onPageChange(meta.page - 1)} />
        <PageButton label="Next page" icon="chevronRight" disabled={disabled || meta.page >= meta.totalPages} onClick={() => onPageChange(meta.page + 1)} />
      </div>
    </div>
  );
}

function PageButton({ label, icon, disabled, onClick }) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className="grid h-8 w-8 place-items-center rounded-lg ring-1 ring-ink-300 hover:bg-ink-100 disabled:cursor-not-allowed disabled:opacity-40"
    >
      <Icon name={icon} className="h-4 w-4" />
    </button>
  );
}
