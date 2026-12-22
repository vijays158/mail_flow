import { useState } from 'react';
import Icon from '../Icon';
import { useApiData } from '../../hooks/useApiData';
import { useDebounce } from '../../hooks/useDebounce';
import { getContacts } from '../../services/contact.service';

// Search subscribed contacts and tick the ones who should receive the campaign.
export default function ContactPicker({ value, onChange }) {
  const [search, setSearch] = useState('');
  const debounced = useDebounce(search.trim());
  const { data, loading } = useApiData(() => getContacts({ search: debounced, status: 'subscribed', limit: 50 }), [debounced]);
  const selected = new Set(value);

  function toggle(id) {
    onChange(selected.has(id) ? value.filter((v) => v !== id) : [...value, id]);
  }

  const contacts = data?.contacts ?? [];
  const allShownSelected = contacts.length > 0 && contacts.every((c) => selected.has(c.id));

  function toggleAllShown() {
    if (allShownSelected) onChange(value.filter((id) => !contacts.some((c) => c.id === id)));
    else onChange([...new Set([...value, ...contacts.map((c) => c.id)])]);
  }

  return (
    <div className="rounded-lg border border-ink-300">
      <div className="flex items-center gap-2 border-b border-ink-100 p-2">
        <div className="relative flex-1">
          <Icon name="search" className="pointer-events-none absolute top-1/2 left-2.5 h-4 w-4 -translate-y-1/2 text-ink-500" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search contacts"
            aria-label="Search contacts to select"
            className="h-9 w-full rounded-md border border-ink-300 pr-2 pl-8 text-sm focus:border-brand-500 focus:outline-none"
          />
        </div>
        <span className="shrink-0 text-sm text-ink-500">{value.length} selected</span>
        {value.length > 0 && (
          <button type="button" onClick={() => onChange([])} className="text-sm font-medium text-brand-600 hover:text-brand-700">
            Clear
          </button>
        )}
      </div>
      <div className={`max-h-64 overflow-y-auto ${loading ? 'opacity-60' : ''}`}>
        {contacts.length === 0 ? (
          <p className="p-4 text-center text-sm text-ink-500">{loading ? 'Loading…' : 'No subscribed contacts found.'}</p>
        ) : (
          <>
            <label className="flex cursor-pointer items-center gap-3 border-b border-ink-100 bg-canvas px-3 py-2 text-xs font-medium text-ink-500">
              <input type="checkbox" checked={allShownSelected} onChange={toggleAllShown} className="h-4 w-4 accent-brand-600" />
              Select all shown ({contacts.length})
            </label>
            {contacts.map((c) => (
              <label key={c.id} className="flex cursor-pointer items-center gap-3 px-3 py-2 text-sm hover:bg-canvas">
                <input type="checkbox" checked={selected.has(c.id)} onChange={() => toggle(c.id)} className="h-4 w-4 accent-brand-600" />
                <span className="font-medium">{c.name}</span>
                <span className="truncate text-ink-500">{c.email}</span>
              </label>
            ))}
          </>
        )}
      </div>
      {data?.meta?.total > contacts.length && (
        <p className="border-t border-ink-100 px-3 py-2 text-xs text-ink-500">Showing the first {contacts.length} of {data.meta.total}. Search to find others.</p>
      )}
    </div>
  );
}
