export default function Tag({ children, onRemove }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-md bg-ink-100 px-2 py-0.5 text-xs font-medium text-ink-700">
      {children}
      {onRemove && (
        <button type="button" onClick={onRemove} className="text-ink-500 hover:text-ink-900" aria-label={`Remove tag ${children}`}>
          ×
        </button>
      )}
    </span>
  );
}
