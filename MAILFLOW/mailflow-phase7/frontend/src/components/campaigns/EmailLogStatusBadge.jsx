import StatusBadge from '../StatusBadge';
import { EMAIL_STATUS_HELP, EMAIL_STATUS_LABELS } from '../../utils/emailStatus';

const TONES = { pending: 'neutral', sent: 'success', failed: 'danger', opened: 'info' };

export default function EmailLogStatusBadge({ status }) {
  return (
    <span title={EMAIL_STATUS_HELP[status]}>
      <StatusBadge tone={TONES[status]}>{EMAIL_STATUS_LABELS[status] ?? status}</StatusBadge>
    </span>
  );
}
