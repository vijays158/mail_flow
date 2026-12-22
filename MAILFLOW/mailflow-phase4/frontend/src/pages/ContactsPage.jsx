import { useState } from 'react';
import PageHeader from '../components/ui/PageHeader';
import Button from '../components/ui/Button';
import Select from '../components/ui/Select';
import Pagination from '../components/ui/Pagination';
import EmptyState from '../components/ui/EmptyState';
import ConfirmDialog from '../components/ui/ConfirmDialog';
import Tag from '../components/ui/Tag';
import StatusBadge from '../components/StatusBadge';
import Icon from '../components/Icon';
import ContactFormModal from '../components/contacts/ContactFormModal';
import ImportContactsModal from '../components/contacts/ImportContactsModal';
import { useApiData } from '../hooks/useApiData';
import { useDebounce } from '../hooks/useDebounce';
import { useToast } from '../hooks/useToast';
import { getContacts, getContactTags, deleteContact, unsubscribeContact, resubscribeContact } from '../services/contact.service';
import { formatDate, pluralize } from '../utils/format';

const PAGE_SIZE = 20;

export default function ContactsPage() {
  const toast = useToast();

  // Filters. Changing any of them goes back to page 1.
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [tag, setTag] = useState('');
  const [status, setStatus] = useState('all');
  const debouncedSearch = useDebounce(search.trim());

  const params = { page, limit: PAGE_SIZE, search: debouncedSearch, tag, status };
  const contactsQuery = useApiData(() => getContacts(params), [params]);
  const tagsQuery = useApiData(() => getContactTags(), []);

  // Dialog state
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [importOpen, setImportOpen] = useState(false);
  const [toDelete, setToDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [busyId, setBusyId] = useState(null);

  const contacts = contactsQuery.data?.contacts ?? [];
  const meta = contactsQuery.data?.meta;
  const tags = tagsQuery.data ?? [];
  const hasFilters = Boolean(debouncedSearch || tag || status !== 'all');
  const firstLoad = contactsQuery.loading && !contactsQuery.data;

  function refreshAll() {
    contactsQuery.reload();
    tagsQuery.reload();
  }

  function openAdd() {
    setEditing(null);
    setFormOpen(true);
  }

  function openEdit(contact) {
    setEditing(contact);
    setFormOpen(true);
  }

  async function toggleSubscription(contact) {
    setBusyId(contact.id);
    try {
      if (contact.isUnsubscribed) {
        await resubscribeContact(contact.id);
        toast.success(`${contact.name} is subscribed again`);
      } else {
        await unsubscribeContact(contact.id);
        toast.success(`${contact.name} is unsubscribed and will not receive campaigns`);
      }
      contactsQuery.reload();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusyId(null);
    }
  }

  async function confirmDelete() {
    setDeleting(true);
    try {
      await deleteContact(toDelete.id);
      toast.success('Contact deleted');
      setToDelete(null);
      // If we just deleted the only row on the last page, step back one page.
      if (contacts.length === 1 && page > 1) setPage(page - 1);
      refreshAll();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setDeleting(false);
    }
  }

  return (
    <>
      <PageHeader
        title="Contacts"
        description={meta ? `${pluralize(meta.total, 'contact')}${hasFilters ? ' match your filters' : ''}` : 'People who receive your campaigns.'}
        actions={
          <>
            <Button variant="secondary" onClick={() => setImportOpen(true)}>
              <Icon name="upload" className="h-4 w-4" /> Import CSV
            </Button>
            <Button onClick={openAdd}>
              <Icon name="plus" className="h-4 w-4" /> Add contact
            </Button>
          </>
        }
      />

      <div className="rounded-xl border border-ink-100 bg-surface shadow-sm">
        {/* Toolbar */}
        <div className="flex flex-col gap-3 border-b border-ink-100 p-4 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Icon name="search" className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-ink-500" />
            <input
              type="search"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search by name or email"
              aria-label="Search contacts"
              className="h-10 w-full rounded-lg border border-ink-300 pr-3 pl-9 text-sm focus:border-brand-500 focus:ring-2 focus:ring-brand-100 focus:outline-none"
            />
          </div>
          <Select
            aria-label="Filter by tag"
            value={tag}
            onChange={(e) => {
              setTag(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All tags</option>
            {tags.map((t) => (
              <option key={t.name} value={t.name}>
                {t.name} ({t.count})
              </option>
            ))}
          </Select>
          <Select
            aria-label="Filter by status"
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              setPage(1);
            }}
          >
            <option value="all">All statuses</option>
            <option value="subscribed">Subscribed</option>
            <option value="unsubscribed">Unsubscribed</option>
          </Select>
        </div>

        {/* Table / states */}
        {contactsQuery.error && !contactsQuery.data ? (
          <EmptyState
            icon="alert"
            title="Could not load contacts"
            description={contactsQuery.error}
            action={<Button variant="secondary" onClick={contactsQuery.reload}>Try again</Button>}
          />
        ) : firstLoad ? (
          <TableSkeleton />
        ) : contacts.length === 0 ? (
          hasFilters ? (
            <EmptyState
              icon="search"
              title="No contacts match your filters"
              description="Try a different search term, tag or status."
              action={
                <Button
                  variant="secondary"
                  onClick={() => {
                    setSearch('');
                    setTag('');
                    setStatus('all');
                    setPage(1);
                  }}
                >
                  Clear filters
                </Button>
              }
            />
          ) : (
            <EmptyState
              title="No contacts yet"
              description="Add your first contact, or import a list from a CSV file."
              action={
                <div className="flex gap-3">
                  <Button variant="secondary" onClick={() => setImportOpen(true)}>Import CSV</Button>
                  <Button onClick={openAdd}>Add contact</Button>
                </div>
              }
            />
          )
        ) : (
          <div className={contactsQuery.loading ? 'opacity-60 transition-opacity' : 'transition-opacity'}>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] text-left text-sm">
                <thead className="bg-canvas text-xs tracking-wide text-ink-500 uppercase">
                  <tr>
                    <th className="px-4 py-3 font-medium">Name</th>
                    <th className="px-4 py-3 font-medium">Email</th>
                    <th className="px-4 py-3 font-medium">Tags</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                    <th className="px-4 py-3 font-medium">Added</th>
                    <th className="px-4 py-3 text-right font-medium">
                      <span className="sr-only">Actions</span>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-ink-100">
                  {contacts.map((c) => (
                    <tr key={c.id} className="hover:bg-canvas/60">
                      <td className="px-4 py-3 font-medium text-ink-900">{c.name}</td>
                      <td className="px-4 py-3 text-ink-700">{c.email}</td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap gap-1">
                          {c.tags.length === 0 ? <span className="text-ink-500">-</span> : c.tags.map((t) => <Tag key={t}>{t}</Tag>)}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        {c.isUnsubscribed ? <StatusBadge tone="neutral">Unsubscribed</StatusBadge> : <StatusBadge tone="success">Subscribed</StatusBadge>}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-ink-500">{formatDate(c.createdAt)}</td>
                      <td className="px-4 py-3">
                        <div className="flex justify-end gap-1">
                          <RowAction icon="pencil" label={`Edit ${c.name}`} onClick={() => openEdit(c)} />
                          <RowAction
                            icon={c.isUnsubscribed ? 'userPlus' : 'userMinus'}
                            label={c.isUnsubscribed ? `Resubscribe ${c.name}` : `Unsubscribe ${c.name}`}
                            onClick={() => toggleSubscription(c)}
                            disabled={busyId === c.id}
                          />
                          <RowAction icon="trash" label={`Delete ${c.name}`} danger onClick={() => setToDelete(c)} />
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination meta={meta} onPageChange={setPage} disabled={contactsQuery.loading} />
          </div>
        )}
      </div>

      <ContactFormModal
        open={formOpen}
        contact={editing}
        tagSuggestions={tags.map((t) => t.name)}
        onClose={() => setFormOpen(false)}
        onSaved={() => {
          setFormOpen(false);
          refreshAll();
        }}
      />
      <ImportContactsModal open={importOpen} onClose={() => setImportOpen(false)} onImported={refreshAll} />
      <ConfirmDialog
        open={Boolean(toDelete)}
        title="Delete contact?"
        message={toDelete ? `${toDelete.name} (${toDelete.email}) will be permanently removed. This cannot be undone.` : ''}
        confirmLabel="Delete contact"
        loading={deleting}
        onConfirm={confirmDelete}
        onClose={() => setToDelete(null)}
      />
    </>
  );
}

function RowAction({ icon, label, onClick, danger, disabled }) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      onClick={onClick}
      disabled={disabled}
      className={`rounded-lg p-1.5 disabled:opacity-40 ${danger ? 'text-ink-500 hover:bg-red-50 hover:text-red-600' : 'text-ink-500 hover:bg-ink-100 hover:text-ink-900'}`}
    >
      <Icon name={icon} className="h-4 w-4" />
    </button>
  );
}

function TableSkeleton() {
  return (
    <div className="space-y-3 p-4" aria-label="Loading contacts">
      {Array.from({ length: 6 }, (_, i) => (
        <div key={i} className="h-9 animate-pulse rounded-lg bg-ink-100" />
      ))}
    </div>
  );
}
