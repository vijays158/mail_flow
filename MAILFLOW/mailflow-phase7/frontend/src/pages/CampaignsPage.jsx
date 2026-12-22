import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import PageHeader from '../components/ui/PageHeader';
import Button from '../components/ui/Button';
import Pagination from '../components/ui/Pagination';
import EmptyState from '../components/ui/EmptyState';
import ConfirmDialog from '../components/ui/ConfirmDialog';
import Icon from '../components/Icon';
import CampaignStatusBadge from '../components/campaigns/CampaignStatusBadge';
import { useApiData } from '../hooks/useApiData';
import { useToast } from '../hooks/useToast';
import { getCampaigns, deleteCampaign } from '../services/campaign.service';
import { formatDateTime } from '../utils/format';
import { cn } from '../utils/cn';

const FILTERS = [
  { value: '', label: 'All' },
  { value: 'draft', label: 'Drafts' },
  { value: 'scheduled', label: 'Scheduled' },
  { value: 'sending', label: 'Sending' },
  { value: 'completed', label: 'Completed' },
  { value: 'failed', label: 'Failed' },
  { value: 'cancelled', label: 'Cancelled' },
];

export default function CampaignsPage() {
  const navigate = useNavigate();
  const toast = useToast();
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const { data, error, loading, reload } = useApiData(() => getCampaigns({ status, page, limit: 20 }), [status, page]);
  const [toDelete, setToDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const campaigns = data?.campaigns ?? [];

  async function confirmDelete() {
    setDeleting(true);
    try {
      await deleteCampaign(toDelete.id);
      toast.success('Campaign deleted');
      setToDelete(null);
      reload();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setDeleting(false);
    }
  }

  return (
    <>
      <PageHeader
        title="Campaigns"
        description="Send a template to your contacts and follow its delivery."
        actions={
          <Button onClick={() => navigate('/app/campaigns/new')}>
            <Icon name="plus" className="h-4 w-4" /> New campaign
          </Button>
        }
      />

      <div className="mb-4 flex flex-wrap gap-1 rounded-lg bg-ink-100 p-1 sm:inline-flex" role="tablist" aria-label="Filter by status">
        {FILTERS.map((f) => (
          <button
            key={f.value}
            type="button"
            role="tab"
            aria-selected={status === f.value}
            onClick={() => {
              setStatus(f.value);
              setPage(1);
            }}
            className={cn('rounded-md px-3 py-1.5 text-sm font-medium', status === f.value ? 'bg-surface text-ink-900 shadow-sm' : 'text-ink-500 hover:text-ink-900')}
          >
            {f.label}
          </button>
        ))}
      </div>

      <div className="rounded-xl border border-ink-100 bg-surface shadow-sm">
        {error && !data ? (
          <EmptyState icon="alert" title="Could not load campaigns" description={error} action={<Button variant="secondary" onClick={reload}>Try again</Button>} />
        ) : !data ? (
          <div className="space-y-3 p-4">
            {Array.from({ length: 4 }, (_, i) => (
              <div key={i} className="h-10 animate-pulse rounded-lg bg-ink-100" />
            ))}
          </div>
        ) : campaigns.length === 0 ? (
          status ? (
            <EmptyState icon="send" title={`No ${status} campaigns`} />
          ) : (
            <EmptyState
              icon="send"
              title="No campaigns yet"
              description="Pick a template and an audience, preview it, and send it out."
              action={<Button onClick={() => navigate('/app/campaigns/new')}>Create your first campaign</Button>}
            />
          )
        ) : (
          <div className={loading ? 'opacity-60' : ''}>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] text-left text-sm">
                <thead className="bg-canvas text-xs tracking-wide text-ink-500 uppercase">
                  <tr>
                    <th className="px-4 py-3 font-medium">Campaign</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                    <th className="px-4 py-3 font-medium">Recipients</th>
                    <th className="px-4 py-3 font-medium">Sent / Failed</th>
                    <th className="px-4 py-3 font-medium">Date</th>
                    <th className="px-4 py-3">
                      <span className="sr-only">Actions</span>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-ink-100">
                  {campaigns.map((c) => {
                    const notSent = ['draft', 'scheduled', 'cancelled'].includes(c.status);
                    const href = c.status === 'draft' ? `/app/campaigns/${c.id}/edit` : `/app/campaigns/${c.id}`;
                    return (
                      <tr key={c.id} className="hover:bg-canvas/60">
                        <td className="px-4 py-3">
                          <Link to={href} className="font-medium text-ink-900 hover:text-brand-700">
                            {c.name}
                          </Link>
                          <p className="text-xs text-ink-500">{c.templateName ?? 'Template deleted'}</p>
                        </td>
                        <td className="px-4 py-3">
                          <CampaignStatusBadge status={c.status} />
                        </td>
                        <td className="px-4 py-3 text-ink-700">{notSent ? '-' : c.totalRecipients.toLocaleString()}</td>
                        <td className="px-4 py-3 text-ink-700">
                          {notSent ? (
                            '-'
                          ) : (
                            <>
                              <span className="text-emerald-700">{c.sentCount.toLocaleString()}</span> / <span className={c.failedCount ? 'text-red-700' : ''}>{c.failedCount.toLocaleString()}</span>
                            </>
                          )}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap text-ink-500">
                          {c.status === 'scheduled' ? (
                            <span className="text-amber-700">Scheduled {formatDateTime(c.scheduledAt)}</span>
                          ) : c.completedAt ? (
                            `Sent ${formatDateTime(c.completedAt)}`
                          ) : c.startedAt ? (
                            `Started ${formatDateTime(c.startedAt)}`
                          ) : (
                            `Created ${formatDateTime(c.createdAt)}`
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex justify-end gap-1">
                            {c.status === 'draft' || c.status === 'cancelled' ? (
                              <>
                                <IconLink to={`/app/campaigns/${c.id}/edit`} icon="pencil" label={`Edit ${c.name}`} />
                                <button
                                  type="button"
                                  aria-label={`Delete ${c.name}`}
                                  title={`Delete ${c.name}`}
                                  onClick={() => setToDelete(c)}
                                  className="rounded-lg p-1.5 text-ink-500 hover:bg-red-50 hover:text-red-600"
                                >
                                  <Icon name="trash" className="h-4 w-4" />
                                </button>
                              </>
                            ) : (
                              <IconLink to={href} icon="chart" label={`View ${c.name}`} />
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <Pagination meta={data.meta} onPageChange={setPage} disabled={loading} />
          </div>
        )}
      </div>

      <ConfirmDialog
        open={Boolean(toDelete)}
        title="Delete draft?"
        message={toDelete ? `The draft "${toDelete.name}" will be permanently deleted.` : ''}
        confirmLabel="Delete draft"
        loading={deleting}
        onConfirm={confirmDelete}
        onClose={() => setToDelete(null)}
      />
    </>
  );
}

function IconLink({ to, icon, label }) {
  return (
    <Link to={to} aria-label={label} title={label} className="rounded-lg p-1.5 text-ink-500 hover:bg-ink-100 hover:text-ink-900">
      <Icon name={icon} className="h-4 w-4" />
    </Link>
  );
}
