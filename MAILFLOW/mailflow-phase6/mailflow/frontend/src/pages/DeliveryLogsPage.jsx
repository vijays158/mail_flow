import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import PageHeader from '../components/ui/PageHeader';
import Button from '../components/ui/Button';
import Select from '../components/ui/Select';
import Pagination from '../components/ui/Pagination';
import EmptyState from '../components/ui/EmptyState';
import Icon from '../components/Icon';
import EmailLogStatusBadge from '../components/campaigns/EmailLogStatusBadge';
import { useApiData } from '../hooks/useApiData';
import { useDebounce } from '../hooks/useDebounce';
import { getEmailLogs, getEmailLogSummary } from '../services/emailLog.service';
import { getCampaigns } from '../services/campaign.service';
import { EMAIL_STATUS_HELP } from '../utils/emailStatus';
import { formatDateTime, pluralize } from '../utils/format';
import { cn } from '../utils/cn';

const PAGE_SIZE = 25;
const STATUS_TABS = [
  { value: '', label: 'All' },
  { value: 'sent', label: 'Sent' },
  { value: 'opened', label: 'Opened' },
  { value: 'failed', label: 'Failed' },
  { value: 'pending', label: 'Pending' },
];

// Every email MailFlow has tried to send, across all campaigns, with real per-recipient status.
export default function DeliveryLogsPage() {
  // ?campaignId=... lets the campaign page link straight to its logs.
  const [searchParams, setSearchParams] = useSearchParams();
  const campaignId = searchParams.get('campaignId') ?? '';
  const [status, setStatus] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const debouncedSearch = useDebounce(search.trim());

  const filters = { campaignId, search: debouncedSearch };
  const logsQuery = useApiData(() => getEmailLogs({ ...filters, status, page, limit: PAGE_SIZE }), [filters, status, page]);
  const summaryQuery = useApiData(() => getEmailLogSummary(filters), [filters]);
  // Campaigns for the filter (drafts have no logs, so they're left out).
  const campaignsQuery = useApiData(() => getCampaigns({ limit: 100 }), []);

  const logs = logsQuery.data?.logs ?? [];
  const counts = summaryQuery.data?.counts;
  const total = summaryQuery.data?.total;
  const campaigns = (campaignsQuery.data?.campaigns ?? []).filter((c) => c.status !== 'draft');
  const hasFilters = Boolean(campaignId || debouncedSearch || status);
  const firstLoad = logsQuery.loading && !logsQuery.data;

  function setCampaign(id) {
    setSearchParams(id ? { campaignId: id } : {});
    setPage(1);
  }

  function clearFilters() {
    setSearch('');
    setStatus('');
    setCampaign('');
  }

  function refresh() {
    logsQuery.reload();
    summaryQuery.reload();
  }

  return (
    <>
      <PageHeader
        title="Delivery logs"
        description={total !== undefined ? `${pluralize(total, 'email')}${campaignId || debouncedSearch ? ' match your filters' : ' across all campaigns'}` : 'Every email MailFlow has sent or tried to send.'}
        actions={
          <Button variant="secondary" onClick={refresh} loading={logsQuery.loading && Boolean(logsQuery.data)}>
            Refresh
          </Button>
        }
      />

      <div className="rounded-xl border border-ink-100 bg-surface shadow-sm">
        {/* Status tabs with live counts */}
        <div className="flex gap-1 overflow-x-auto border-b border-ink-100 px-4 pt-3" role="tablist" aria-label="Filter by status">
          {STATUS_TABS.map((tab) => {
            const count = tab.value ? counts?.[tab.value] : total;
            const active = status === tab.value;
            return (
              <button
                key={tab.value || 'all'}
                type="button"
                role="tab"
                aria-selected={active}
                title={EMAIL_STATUS_HELP[tab.value]}
                onClick={() => {
                  setStatus(tab.value);
                  setPage(1);
                }}
                className={cn(
                  '-mb-px flex items-center gap-2 border-b-2 px-3 pb-3 text-sm font-medium whitespace-nowrap transition-colors',
                  active ? 'border-brand-600 text-brand-700' : 'border-transparent text-ink-500 hover:text-ink-900'
                )}
              >
                {tab.label}
                {count !== undefined && (
                  <span className={cn('rounded-full px-2 py-0.5 text-xs', active ? 'bg-brand-50 text-brand-700' : 'bg-ink-100 text-ink-700')}>
                    {count.toLocaleString()}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Search + campaign filter */}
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
              placeholder="Search by recipient name or email"
              aria-label="Search delivery logs"
              className="h-10 w-full rounded-lg border border-ink-300 pr-3 pl-9 text-sm focus:border-brand-500 focus:ring-2 focus:ring-brand-100 focus:outline-none"
            />
          </div>
          <Select aria-label="Filter by campaign" value={campaignId} onChange={(e) => setCampaign(e.target.value)}>
            <option value="">All campaigns</option>
            {campaigns.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
            {/* Keep a campaign from the URL selectable even if it isn't in the first 100. */}
            {campaignId && campaignsQuery.data && !campaigns.some((c) => c.id === campaignId) && <option value={campaignId}>Selected campaign</option>}
          </Select>
        </div>

        {logsQuery.error && !logsQuery.data ? (
          <EmptyState icon="alert" title="Could not load delivery logs" description={logsQuery.error} action={<Button variant="secondary" onClick={refresh}>Try again</Button>} />
        ) : firstLoad ? (
          <p className="p-10 text-center text-sm text-ink-500">Loading…</p>
        ) : logs.length === 0 ? (
          hasFilters ? (
            <EmptyState icon="search" title="No emails match your filters" description="Try another status, campaign or search term." action={<Button variant="secondary" onClick={clearFilters}>Clear filters</Button>} />
          ) : (
            <EmptyState
              icon="logs"
              title="No emails sent yet"
              description="When you send a campaign, every email and what happened to it appears here."
              action={<Link to="/app/campaigns/new" className="text-sm font-medium text-brand-600 hover:text-brand-700">Create a campaign</Link>}
            />
          )
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[860px] text-left text-sm">
                <thead className="bg-canvas text-xs tracking-wide text-ink-500 uppercase">
                  <tr>
                    <th className="px-4 py-3 font-medium">Recipient</th>
                    <th className="px-4 py-3 font-medium">Campaign</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                    <th className="px-4 py-3 font-medium">Sent</th>
                    <th className="px-4 py-3 font-medium">Opened</th>
                    <th className="px-4 py-3 font-medium">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-ink-100">
                  {logs.map((log) => (
                    <tr key={log.id} className="align-top">
                      <td className="px-4 py-3">
                        <p className="font-medium">{log.recipientName || '-'}</p>
                        <p className="text-xs text-ink-500">{log.recipientEmail}</p>
                      </td>
                      <td className="px-4 py-3">
                        {log.campaignName ? (
                          <Link to={`/app/campaigns/${log.campaignId}`} className="font-medium text-ink-900 hover:text-brand-700">
                            {log.campaignName}
                          </Link>
                        ) : (
                          <span className="text-ink-500">Deleted campaign</span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <EmailLogStatusBadge status={log.status} />
                        {log.unsubscribedAt && <p className="mt-1 text-xs text-amber-700">Unsubscribed via this email</p>}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-ink-500">{formatDateTime(log.sentAt)}</td>
                      <td className="px-4 py-3 whitespace-nowrap text-ink-500">{formatDateTime(log.openedAt)}</td>
                      <td className="max-w-xs px-4 py-3 text-ink-700">
                        {log.errorMessage ? (
                          <span className="break-words text-red-700">{log.errorMessage}</span>
                        ) : log.previewUrl ? (
                          <a href={log.previewUrl} target="_blank" rel="noreferrer" className="font-medium text-brand-600 hover:text-brand-700">
                            View <span className="sr-only">email sent to {log.recipientEmail}</span>on Ethereal
                          </a>
                        ) : (
                          '-'
                        )}
                        {log.attempts > 1 && <p className="mt-0.5 text-xs text-ink-500">{log.attempts} attempts</p>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination meta={logsQuery.data?.meta} onPageChange={setPage} disabled={logsQuery.loading} />
          </>
        )}
      </div>

      <div className="mt-4 grid gap-3 text-xs leading-5 text-ink-500 sm:grid-cols-3">
        <p>
          <span className="font-semibold text-ink-700">Sent</span> means the SMTP server accepted the email. With Ethereal, emails are caught for
          testing and never reach a real inbox, so actual delivery can't be confirmed.
        </p>
        <p>
          <span className="font-semibold text-ink-700">Opened</span> means the recipient's email client loaded a tiny tracking image. Clients
          that block images are never counted, and some privacy features load images automatically.
        </p>
        <p>
          <span className="font-semibold text-ink-700">Failed</span> emails show the SMTP server's reason. Temporary errors are retried
          automatically before an email is marked failed.
        </p>
      </div>
    </>
  );
}
