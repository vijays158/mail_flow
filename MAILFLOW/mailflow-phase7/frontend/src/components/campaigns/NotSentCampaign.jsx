import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import Button from '../ui/Button';
import ConfirmDialog from '../ui/ConfirmDialog';
import Icon from '../Icon';
import CampaignStatusBadge from './CampaignStatusBadge';
import ScheduleModal from './ScheduleModal';
import { useApiData } from '../../hooks/useApiData';
import { useToast } from '../../hooks/useToast';
import { previewAudience, scheduleCampaign, cancelCampaign, deleteCampaign } from '../../services/campaign.service';
import { formatDateTime, pluralize } from '../../utils/format';
import { localTimeZone, relativeTime } from '../../utils/datetime';

// Campaign page for a campaign that hasn't been sent: scheduled (waiting) or cancelled.
export default function NotSentCampaign({ campaign, onChanged }) {
  const navigate = useNavigate();
  const toast = useToast();
  const [now, setNow] = useState(() => Date.now());
  const [scheduleOpen, setScheduleOpen] = useState(false);
  const [scheduleKey, setScheduleKey] = useState(0);
  const [confirm, setConfirm] = useState(null); // 'cancel' | 'delete'
  const [busy, setBusy] = useState(false);

  const isScheduled = campaign.status === 'scheduled';
  const audienceQuery = useApiData(
    () => previewAudience({ audienceType: campaign.audienceType, tags: campaign.tags, contactIds: campaign.contactIds }),
    [campaign.id, campaign.audienceType, campaign.tags, campaign.contactIds]
  );
  const audience = audienceQuery.data;

  // Keep "in 5 minutes" up to date.
  useEffect(() => {
    if (!isScheduled) return undefined;
    const timer = setInterval(() => setNow(Date.now()), 15_000);
    return () => clearInterval(timer);
  }, [isScheduled]);

  async function reschedule(date) {
    await scheduleCampaign(campaign.id, date); // errors are shown inside the dialog
    toast.success(`Rescheduled for ${formatDateTime(date)}`);
    setScheduleOpen(false);
    onChanged();
  }

  async function runConfirmed() {
    setBusy(true);
    try {
      if (confirm === 'cancel') {
        await cancelCampaign(campaign.id);
        toast.success('Schedule cancelled. Nothing was sent.');
        onChanged();
      } else {
        await deleteCampaign(campaign.id);
        toast.success('Campaign deleted');
        navigate('/app/campaigns', { replace: true });
      }
      setConfirm(null);
    } catch (err) {
      toast.error(err.message);
      setConfirm(null);
      onChanged(); // e.g. "too late to cancel": show the real status
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Link to="/app/campaigns" className="inline-flex items-center gap-1 text-sm text-ink-500 hover:text-ink-900">
        <Icon name="arrowLeft" className="h-4 w-4" /> Campaigns
      </Link>
      <div className="mt-1 mb-6 flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">{campaign.name}</h1>
        <CampaignStatusBadge status={campaign.status} />
      </div>

      <div className="rounded-xl border border-ink-100 bg-surface p-6 shadow-sm">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex gap-4">
            <span className={`grid h-12 w-12 shrink-0 place-items-center rounded-full ${isScheduled ? 'bg-amber-50 text-amber-600' : 'bg-ink-100 text-ink-500'}`}>
              <Icon name={isScheduled ? 'clock' : 'close'} className="h-6 w-6" />
            </span>
            <div>
              {isScheduled ? (
                <>
                  <p className="text-sm text-ink-500">Will be sent automatically on</p>
                  <p className="text-xl font-semibold">{formatDateTime(campaign.scheduledAt)}</p>
                  <p className="mt-0.5 text-sm text-ink-500">
                    {new Date(campaign.scheduledAt).getTime() <= now ? 'Due now, starting shortly…' : relativeTime(campaign.scheduledAt, now)} · {localTimeZone()}
                  </p>
                </>
              ) : (
                <>
                  <p className="text-xl font-semibold">Cancelled</p>
                  <p className="mt-0.5 text-sm text-ink-500">
                    Nothing was sent{campaign.scheduledAt ? `. It had been scheduled for ${formatDateTime(campaign.scheduledAt)}` : ''}.
                  </p>
                </>
              )}
            </div>
          </div>
          <div className="flex flex-wrap gap-3">
            {isScheduled ? (
              <>
                <Button
                  variant="secondary"
                  onClick={() => {
                    setScheduleKey((k) => k + 1);
                    setScheduleOpen(true);
                  }}
                >
                  Change time
                </Button>
                <Button variant="danger" onClick={() => setConfirm('cancel')}>
                  Cancel schedule
                </Button>
              </>
            ) : (
              <>
                <Link
                  to={`/app/campaigns/${campaign.id}/edit`}
                  className="inline-flex h-10 items-center gap-2 rounded-lg bg-brand-600 px-4 text-sm font-medium text-white hover:bg-brand-700"
                >
                  <Icon name="pencil" className="h-4 w-4" /> Edit and send again
                </Link>
                <Button variant="secondary" onClick={() => setConfirm('delete')}>
                  <Icon name="trash" className="h-4 w-4" /> Delete
                </Button>
              </>
            )}
          </div>
        </div>

        <dl className="mt-6 grid gap-4 border-t border-ink-100 pt-5 text-sm sm:grid-cols-3">
          <div>
            <dt className="text-ink-500">Template</dt>
            <dd className="mt-0.5 font-medium">{campaign.templateName ?? 'Template deleted'}</dd>
          </div>
          <div>
            <dt className="text-ink-500">Audience</dt>
            <dd className="mt-0.5 font-medium">
              {campaign.audienceType === 'all'
                ? 'All subscribed contacts'
                : campaign.audienceType === 'tags'
                  ? `Tags: ${campaign.tags.join(', ')}`
                  : pluralize(campaign.contactIds.length, 'selected contact')}
            </dd>
          </div>
          <div>
            <dt className="text-ink-500">{isScheduled ? 'Would receive it right now' : 'Would receive it'}</dt>
            <dd className="mt-0.5 font-medium">
              {audience ? pluralize(audience.eligible, 'subscribed contact') : '…'}
              {audience?.excludedUnsubscribed > 0 && <span className="font-normal text-ink-500"> ({audience.excludedUnsubscribed} unsubscribed skipped)</span>}
            </dd>
          </div>
        </dl>
        {isScheduled && (
          <p className="mt-4 text-xs leading-5 text-ink-500">
            The list of recipients is worked out at sending time, so contacts added or unsubscribed before then are taken into account. If the template
            is deleted before then, the campaign is marked failed instead of being sent.
          </p>
        )}
      </div>

      <ScheduleModal
        key={scheduleKey}
        open={scheduleOpen}
        title="Change scheduled time"
        initialDate={campaign.scheduledAt}
        onClose={() => setScheduleOpen(false)}
        onConfirm={reschedule}
        recipientsText={audience ? `It will be emailed to ${pluralize(audience.eligible, 'subscribed contact')} on` : ''}
      />
      <ConfirmDialog
        open={confirm !== null}
        title={confirm === 'cancel' ? 'Cancel this scheduled campaign?' : 'Delete this campaign?'}
        message={
          confirm === 'cancel'
            ? 'It will not be sent. You can edit it and send or schedule it again later.'
            : `"${campaign.name}" will be deleted permanently.`
        }
        confirmLabel={confirm === 'cancel' ? 'Cancel schedule' : 'Delete'}
        loading={busy}
        onConfirm={runConfirmed}
        onClose={() => setConfirm(null)}
      />
    </>
  );
}
