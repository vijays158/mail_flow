import StatusBadge from '../StatusBadge';

const TONES = { pending: 'neutral', sent: 'success', failed: 'danger', opened: 'info' };
const LABELS = { pending: 'Pending', sent: 'Sent', failed: 'Failed', opened: 'Opened' };

export default function EmailLogStatusBadge({ status }) {
  return <StatusBadge tone={TONES[status]}>{LABELS[status] ?? status}</StatusBadge>;
}
