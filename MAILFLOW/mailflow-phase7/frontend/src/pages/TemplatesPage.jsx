import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import PageHeader from '../components/ui/PageHeader';
import Button from '../components/ui/Button';
import EmptyState from '../components/ui/EmptyState';
import ConfirmDialog from '../components/ui/ConfirmDialog';
import Icon from '../components/Icon';
import { useApiData } from '../hooks/useApiData';
import { useDebounce } from '../hooks/useDebounce';
import { useToast } from '../hooks/useToast';
import { getTemplates, deleteTemplate, createTemplate } from '../services/template.service';
import { formatDate, pluralize } from '../utils/format';

export default function TemplatesPage() {
  const toast = useToast();
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search.trim());
  const { data: templates, error, loading, reload } = useApiData(() => getTemplates(debouncedSearch), [debouncedSearch]);

  const [toDelete, setToDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [duplicatingId, setDuplicatingId] = useState(null);

  async function confirmDelete() {
    setDeleting(true);
    try {
      await deleteTemplate(toDelete.id);
      toast.success('Template deleted');
      setToDelete(null);
      reload();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setDeleting(false);
    }
  }

  // Saves a copy named "<name> (copy)", "<name> (copy 2)", ... and opens it in the editor.
  async function duplicate(template) {
    setDuplicatingId(template.id);
    const names = new Set((templates ?? []).map((t) => t.name.toLowerCase()));
    let name = `${template.name} (copy)`;
    for (let n = 2; names.has(name.toLowerCase()); n += 1) name = `${template.name} (copy ${n})`;
    try {
      const copy = await createTemplate({ name: name.slice(0, 100), subject: template.subject, body: template.body });
      toast.success('Template duplicated');
      navigate(`/app/templates/${copy.id}`);
    } catch (err) {
      toast.error(err.message);
      setDuplicatingId(null);
    }
  }

  const list = templates ?? [];

  return (
    <>
      <PageHeader
        title="Templates"
        description={templates ? `${pluralize(list.length, 'template')}${debouncedSearch ? ' found' : ''}` : 'Reusable emails with personalised placeholders.'}
        actions={
          <Button onClick={() => navigate('/app/templates/new')}>
            <Icon name="plus" className="h-4 w-4" /> New template
          </Button>
        }
      />

      <div className="relative mb-6 max-w-md">
        <Icon name="search" className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-ink-500" />
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search by name or subject"
          aria-label="Search templates"
          className="h-10 w-full rounded-lg border border-ink-300 bg-surface pr-3 pl-9 text-sm focus:border-brand-500 focus:ring-2 focus:ring-brand-100 focus:outline-none"
        />
      </div>

      {error && !templates ? (
        <div className="rounded-xl border border-ink-100 bg-surface">
          <EmptyState icon="alert" title="Could not load templates" description={error} action={<Button variant="secondary" onClick={reload}>Try again</Button>} />
        </div>
      ) : !templates ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 3 }, (_, i) => (
            <div key={i} className="h-44 animate-pulse rounded-xl bg-ink-100" />
          ))}
        </div>
      ) : list.length === 0 ? (
        <div className="rounded-xl border border-ink-100 bg-surface">
          {debouncedSearch ? (
            <EmptyState icon="search" title="No templates match your search" action={<Button variant="secondary" onClick={() => setSearch('')}>Clear search</Button>} />
          ) : (
            <EmptyState
              icon="template"
              title="No templates yet"
              description="Write an email once, personalise it with {{name}} and {{email}}, and reuse it in any campaign."
              action={<Button onClick={() => navigate('/app/templates/new')}>Create your first template</Button>}
            />
          )}
        </div>
      ) : (
        <div className={`grid gap-4 sm:grid-cols-2 xl:grid-cols-3 ${loading ? 'opacity-60' : ''}`}>
          {list.map((t) => (
            <article key={t.id} className="flex flex-col rounded-xl border border-ink-100 bg-surface p-5 shadow-sm transition-shadow hover:shadow-md">
              <Link to={`/app/templates/${t.id}`} className="group flex-1">
                <h2 className="font-semibold group-hover:text-brand-700">{t.name}</h2>
                <p className="mt-1 truncate text-sm text-ink-700">{t.subject}</p>
                <p className="mt-3 line-clamp-3 text-sm whitespace-pre-line text-ink-500">{t.body}</p>
              </Link>
              <div className="mt-4 flex items-center justify-between border-t border-ink-100 pt-3">
                <span className="text-xs text-ink-500">Edited {formatDate(t.updatedAt)}</span>
                <div className="flex gap-1">
                  <CardAction icon="pencil" label={`Edit ${t.name}`} onClick={() => navigate(`/app/templates/${t.id}`)} />
                  <CardAction icon="copy" label={`Duplicate ${t.name}`} onClick={() => duplicate(t)} disabled={duplicatingId === t.id} />
                  <CardAction icon="trash" label={`Delete ${t.name}`} danger onClick={() => setToDelete(t)} />
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(toDelete)}
        title="Delete template?"
        message={toDelete ? `"${toDelete.name}" will be permanently deleted. This cannot be undone.` : ''}
        confirmLabel="Delete template"
        loading={deleting}
        onConfirm={confirmDelete}
        onClose={() => setToDelete(null)}
      />
    </>
  );
}

function CardAction({ icon, label, onClick, danger, disabled }) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      onClick={onClick}
      disabled={disabled}
      className={`rounded-lg p-1.5 text-ink-500 disabled:opacity-40 ${danger ? 'hover:bg-red-50 hover:text-red-600' : 'hover:bg-ink-100 hover:text-ink-900'}`}
    >
      <Icon name={icon} className="h-4 w-4" />
    </button>
  );
}
