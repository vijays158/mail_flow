import { useEffect, useState } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import EmptyState from '../components/ui/EmptyState';
import Pagination from '../components/ui/Pagination';
import Select from '../components/ui/Select';
import Button from '../components/ui/Button';
import Spinner from '../components/Spinner';
import Icon from '../components/Icon';
import CampaignStatusBadge from '../components/campaigns/CampaignStatusBadge';
import EmailLogStatusBadge from '../components/campaigns/EmailLogStatusBadge';
import NotSentCampaign from '../components/campaigns/NotSentCampaign';
import { useApiData } from '../hooks/useApiData';
import { getCampaign, getEmailLogs } from '../services/campaign.service';
import { formatDateTime } from '../utils/format';

const POLL_MS = 2000;

export default function CampaignDetailPage() {
  const { id } = useParams();
  const campaignQuery = useApiData(() => getCampaign(id), [id]);
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const logsQuery = useApiData(() => getEmailLogs({ campaignId: id, status, page, limit: 20 }), [id, status, page]);

  const campaign = campaignQuery.data;
  const isSending = campaign?.status === 'sending';
  const scheduledAt = campaign?.status === 'scheduled' ? campaign.scheduledAt : null;
  const { reload: reloadCampaign } = campaignQuery;
  const { reload: reloadLogs } = logsQuery;

  // While emails are going out, refresh the numbers and the log every 2 seconds.
  useEffect(() => {
    if (!isSending) return undefined;
    const timer = setInterval(() => {
      reloadCampaign();
      reloadLogs();
    }, POLL_MS);
    return () => clearInterval(timer);
  }, [isSending, reloadCampaign, reloadLogs]);

  // Scheduled: once the time has come, check every few seconds until the scheduler picks it up
  // (then the page switches to the live sending view on its own).
  useEffect(() => {
    if (!scheduledAt) return undefined;
    const timer = setInterval(() => {
      if (new Date(scheduledAt).getTime() <= Date.now()) reloadCampaign();
    }, 5000);
    return () => clearInterval(timer);
  }, [scheduledAt, reloadCampaign]);

  function refreshAll() {
    reloadCampaign();
    reloadLogs();
  }

  if (campaignQuery.error && !campaign) {
    return (
      <div className="rounded-xl border border-ink-100 bg-surface">
        <EmptyState icon="alert" title="Campaign not found" description={campaignQuery.error} action={<Link to="/app/campaigns" className="text-sm font-medium text-brand-600">Back to campaigns</Link>} />
      </div>
    );
  }
  if (!campaign) return <Spinner label="Loading campaign" />;
  if (campaign.status === 'draft') return <Navigate to={`/app/campaigns/${id}/edit`} replace />;
  if (campaign.status === 'scheduled' || campaign.status === 'cancelled') return <NotSentCampaign campaign={campaign} onChanged={reloadCampaign} />;

  const processed = campaign.sentCount + campaign.failedCount;
  const pending = Math.max(0, campaign.totalRecipients - processed);
  const percent = campaign.totalRecipients ? Math.round((processed / campaign.totalRecipients) * 100) : 0;
  const logs = logsQuery.data?.logs ?? [];
  const openRate = campaign.sentCount ? Math.round((campaign.openedCount / campaign.sentCount) * 100) : null;

  return (
    <>
      <Link to="/app/campaigns" className="inline-flex items-center gap-1 text-sm text-ink-500 hover:text-ink-900">
        <Icon name="arrowLeft" className="h-4 w-4" /> Campaigns
      </Link>
      <div className="mt-1 mb-6 flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">{campaign.name}</h1>
        <CampaignStatusBadge status={campaign.status} />
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        <Stat label="Recipients" value={campaign.totalRecipients} />
        <Stat label="Accepted by SMTP server" value={campaign.sentCount} tone="text-emerald-700" />
        <Stat label="Failed" value={campaign.failedCount} tone={campaign.failedCount ? 'text-red-700' : undefined} />
        <Stat label="Pending" value={pending} />
        <Stat label="Opened" value={campaign.openedCount} tone="text-blue-700" hint={openRate !== null ? `${openRate}% of accepted` : null} />
        <Stat label="Unsubscribed" value={campaign.unsubscribedCount ?? 0} tone={campaign.unsubscribedCount ? 'text-amber-700' : undefined} hint="via this email" />
      </div>

      <div className="mt-4 rounded-xl border border-ink-100 bg-surface p-5 shadow-sm">
        <div className="flex items-center justify-between text-sm">
          <span className="font-medium">{isSending ? 'Sending…' : 'Progress'}</span>
          <span className="text-ink-500">
            {processed} of {campaign.totalRecipients} processed ({percent}%)
          </span>
        </div>
        <div className="mt-2 h-2 overflow-hidden rounded-full bg-ink-100" role="progressbar" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100}>
          <div className="h-full bg-brand-600 transition-all" style={{ width: `${percent}%` }} />
        </div>
        <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-3">
          <Detail label="Template">{campaign.templateName ?? '-'}</Detail>
          <Detail label="Started">{formatDateTime(campaign.startedAt)}</Detail>
          <Detail label="Finished">{formatDateTime(campaign.completedAt)}</Detail>
        </dl>
        {campaign.lastError && <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{campaign.lastError}</p>}
        <p className="mt-4 text-xs leading-5 text-ink-500">
          "Accepted" means the SMTP server took the email for delivery. In this test setup the server is Ethereal, which catches every
          email instead of delivering it to a real inbox; use "View" to see each message. "Opened" means the recipient's email client
          loaded a tracking image: clients that block images are not counted, so the real open rate may be higher. Press Refresh to
          see new opens.
        </p>
      </div>

      <div className="mt-6 rounded-xl border border-ink-100 bg-surface shadow-sm">
        <div className="flex items-center justify-between gap-3 border-b border-ink-100 p-4">
          <div className="flex flex-wrap items-center gap-x-3">
            <h2 className="font-semibold">Recipients</h2>
            <Link to={`/app/logs?campaignId=${id}`} className="text-sm font-medium text-brand-600 hover:text-brand-700">
              Open in delivery logs
            </Link>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="secondary" onClick={refreshAll}>
              Refresh
            </Button>
            <Select
              aria-label="Filter by delivery status"
              value={status}
              onChange={(e) => {
                setStatus(e.target.value);
                setPage(1);
              }}
            >
              <option value="">All statuses</option>
              <option value="pending">Pending</option>
              <option value="sent">Sent</option>
              <option value="failed">Failed</option>
              <option value="opened">Opened</option>
            </Select>
          </div>
        </div>
        {logs.length === 0 ? (
          <p className="p-8 text-center text-sm text-ink-500">{logsQuery.data ? 'No recipients with this status.' : 'Loading…'}</p>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] text-left text-sm">
                <thead className="bg-canvas text-xs tracking-wide text-ink-500 uppercase">
                  <tr>
                    <th className="px-4 py-3 font-medium">Recipient</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                    <th className="px-4 py-3 font-medium">Sent</th>
                    <th className="px-4 py-3 font-medium">Opened</th>
                    <th className="px-4 py-3 font-medium">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-ink-100">
                  {logs.map((log) => (
                    <tr key={log.id}>
                      <td className="px-4 py-3">
                        <p className="font-medium">{log.recipientName}</p>
                        <p className="text-xs text-ink-500">{log.recipientEmail}</p>
                      </td>
                      <td className="px-4 py-3">
                        <EmailLogStatusBadge status={log.status} />
                        {log.unsubscribedAt && <p className="mt-1 text-xs text-amber-700">Unsubscribed</p>}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-ink-500">{formatDateTime(log.sentAt)}</td>
                      <td className="px-4 py-3 whitespace-nowrap text-ink-500">{formatDateTime(log.openedAt)}</td>
                      <td className="px-4 py-3 text-ink-700">
                        {log.errorMessage ? (
                          <span className="text-red-700">{log.errorMessage}</span>
                        ) : log.previewUrl ? (
                          <a href={log.previewUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-medium text-brand-600 hover:text-brand-700">
                            View <span className="sr-only">email sent to {log.recipientEmail}</span>on Ethereal
                          </a>
                        ) : (
                          '-'
                        )}
                        {log.attempts > 1 && <span className="ml-2 text-xs text-ink-500">({log.attempts} attempts)</span>}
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
    </>
  );
}

function Stat({ label, value, tone, hint }) {
  return (
    <div className="rounded-xl border border-ink-100 bg-surface p-5 shadow-sm">
      <p className="text-sm text-ink-500">{label}</p>
      <p className={`mt-1 text-2xl font-semibold ${tone ?? 'text-ink-900'}`}>{value.toLocaleString()}</p>
      {hint && <p className="mt-0.5 text-xs text-ink-500">{hint}</p>}
    </div>
  );
}

function Detail({ label, children }) {
  return (
    <div>
      <dt className="text-ink-500">{label}</dt>
      <dd className="mt-0.5 font-medium">{children}</dd>
    </div>
  );
}
