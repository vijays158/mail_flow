import { useState } from 'react';
import Modal from '../ui/Modal';
import Button from '../ui/Button';
import Input from '../ui/Input';
import { defaultScheduleTime, fromLocalInputValue, localTimeZone, relativeTime, toLocalInputValue } from '../../utils/datetime';
import { formatDateTime } from '../../utils/format';

const MIN_AHEAD_MS = 60 * 1000;

// Picks a date and time for a campaign. `onConfirm(date)` should throw an Error to show a message.
// The parent remounts it (key) each time it opens, so the time starts fresh.
export default function ScheduleModal({ open, onClose, onConfirm, initialDate, recipientsText, title = 'Schedule campaign' }) {
  const [value, setValue] = useState(() => toLocalInputValue(initialDate ?? defaultScheduleTime()));
  // Earliest allowed time, fixed when the dialog opens (it remounts each time it opens).
  const [minValue] = useState(() => toLocalInputValue(new Date(Date.now() + MIN_AHEAD_MS)));
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const date = fromLocalInputValue(value);
  const valid = date && !Number.isNaN(date.getTime());

  async function handleConfirm() {
    if (!valid) return setError('Choose a date and time');
    if (date.getTime() < Date.now() + MIN_AHEAD_MS) return setError('Choose a time at least 1 minute in the future');
    setSaving(true);
    setError('');
    try {
      await onConfirm(date);
    } catch (err) {
      setError(err.errors?.[0]?.message ?? err.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={saving ? () => {} : onClose}
      title={title}
      size="sm"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={handleConfirm} loading={saving} disabled={!valid}>
            Schedule
          </Button>
        </>
      }
    >
      <Input
        label="Send on"
        type="datetime-local"
        value={value}
        min={minValue}
        onChange={(e) => {
          setValue(e.target.value);
          setError('');
        }}
        error={error}
        hint={`Your time zone: ${localTimeZone()}`}
      />
      {valid && !error && (
        <p className="mt-4 rounded-lg bg-canvas p-3 text-sm text-ink-700">
          {recipientsText ? `${recipientsText} ` : ''}
          <span className="font-medium text-ink-900">{formatDateTime(date)}</span> ({relativeTime(date)}). You can cancel it any time before then.
        </p>
      )}
    </Modal>
  );
}
