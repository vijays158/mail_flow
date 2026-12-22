import StatusBadge from '../StatusBadge';

const TONES = {
  draft: 'neutral',
  scheduled: 'warning',
  sending: 'info',
  completed: 'success',
  failed: 'danger',
  cancelled: 'neutral',
};

const LABELS = {
  draft: 'Draft',
  scheduled: 'Scheduled',
  sending: 'Sending',
  completed: 'Completed',
  failed: 'Failed',
  cancelled: 'Cancelled',
};

export default function CampaignStatusBadge({ status }) {
  return <StatusBadge tone={TONES[status]}>{LABELS[status] ?? status}</StatusBadge>;
}
