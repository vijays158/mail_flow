import { useId, useState } from 'react';
import Tag from './Tag';
import { cn } from '../../utils/cn';

const MAX_TAGS = 20;
const MAX_TAG_LENGTH = 30;

// Type a tag and press Enter or comma to add it; Backspace on an empty box removes the last one.
// `suggestions` (existing tags) appear as autocomplete options.
export default function TagInput({ label, value = [], onChange, suggestions = [], error }) {
  const [draft, setDraft] = useState('');
  const [localError, setLocalError] = useState('');
  const inputId = useId();
  const listId = useId();

  function addTag(raw) {
    const tag = raw.trim().toLowerCase();
    if (!tag) return;
    if (tag.length > MAX_TAG_LENGTH) return setLocalError(`Tags can be at most ${MAX_TAG_LENGTH} characters`);
    if (value.length >= MAX_TAGS) return setLocalError(`At most ${MAX_TAGS} tags`);
    setLocalError('');
    if (!value.includes(tag)) onChange([...value, tag]);
    setDraft('');
  }

  function handleKeyDown(e) {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault();
      addTag(draft);
    } else if (e.key === 'Backspace' && !draft && value.length > 0) {
      onChange(value.slice(0, -1));
    }
  }

  const shownError = error || localError;

  return (
    <div>
      {label && (
        <label htmlFor={inputId} className="mb-1.5 block text-sm font-medium text-ink-700">
          {label}
        </label>
      )}
      <div
        className={cn(
          'flex min-h-10 flex-wrap items-center gap-1.5 rounded-lg border bg-surface px-2 py-1.5 focus-within:ring-2',
          shownError ? 'border-red-400 focus-within:ring-red-200' : 'border-ink-300 focus-within:border-brand-500 focus-within:ring-brand-100'
        )}
      >
        {value.map((tag) => (
          <Tag key={tag} onRemove={() => onChange(value.filter((t) => t !== tag))}>
            {tag}
          </Tag>
        ))}
        <input
          id={inputId}
          list={listId}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={handleKeyDown}
          onBlur={() => addTag(draft)} // don't lose a tag the user typed but didn't confirm
          placeholder={value.length === 0 ? 'e.g. volunteers, newsletter' : ''}
          className="min-w-24 flex-1 border-0 bg-transparent px-1 text-sm outline-none placeholder:text-ink-500/70"
        />
        <datalist id={listId}>
          {suggestions.filter((s) => !value.includes(s)).map((s) => (
            <option key={s} value={s} />
          ))}
        </datalist>
      </div>
      <p className={cn('mt-1.5 text-sm', shownError ? 'text-red-600' : 'text-ink-500')}>
        {shownError || 'Press Enter or comma to add a tag.'}
      </p>
    </div>
  );
}
