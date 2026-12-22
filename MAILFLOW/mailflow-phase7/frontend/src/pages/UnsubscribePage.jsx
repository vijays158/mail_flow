import { useState } from 'react';
import { useParams } from 'react-router-dom';
import Button from '../components/ui/Button';
import Icon from '../components/Icon';
import Spinner from '../components/Spinner';
import { useApiData } from '../hooks/useApiData';
import { getUnsubscribeInfo, confirmUnsubscribe } from '../services/unsubscribe.service';

// Public page a recipient reaches from the "Unsubscribe" link in a campaign email.
// Opening the page changes nothing; the person must click the button. That protects
// against email security scanners that automatically open every link in an email.
export default function UnsubscribePage() {
  const { token } = useParams();
  const infoQuery = useApiData(() => getUnsubscribeInfo(token), [token]);
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState(null); // 'done' | 'already'
  const [error, setError] = useState('');

  async function handleConfirm() {
    setSubmitting(true);
    setError('');
    try {
      const data = await confirmUnsubscribe(token);
      setResult(data.alreadyUnsubscribed ? 'already' : 'done');
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  const info = infoQuery.data;

  if (infoQuery.loading && !info) return <Spinner label="Loading" />;

  if (infoQuery.error && !info) {
    return (
      <Message icon="alert" tone="text-red-600 bg-red-50" title="Link not valid">
        {infoQuery.error}. If you keep receiving emails you don't want, reply to one of them and ask the sender to remove you.
      </Message>
    );
  }

  if (result || info.isUnsubscribed) {
    return (
      <Message icon="check" tone="text-emerald-600 bg-emerald-50" title={result === 'done' ? "You're unsubscribed" : "You're already unsubscribed"}>
        <span className="font-medium text-ink-900">{info.email}</span> will no longer receive campaign emails from{' '}
        <span className="font-medium text-ink-900">{info.senderName}</span>.
      </Message>
    );
  }

  return (
    <div className="text-center">
      <span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-brand-50 text-brand-600">
        <Icon name="mail" className="h-6 w-6" />
      </span>
      <h1 className="mt-4 text-xl font-semibold">Unsubscribe?</h1>
      <p className="mt-2 text-sm text-ink-500">
        Stop receiving campaign emails from <span className="font-medium text-ink-900">{info.senderName}</span> at{' '}
        <span className="font-medium text-ink-900">{info.email}</span>.
      </p>
      {error && <p className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">{error}</p>}
      <Button className="mt-6 w-full" onClick={handleConfirm} loading={submitting}>
        Unsubscribe
      </Button>
      <p className="mt-3 text-xs text-ink-500">You can close this page if you want to keep receiving emails.</p>
    </div>
  );
}

function Message({ icon, tone, title, children }) {
  return (
    <div className="text-center" role="status">
      <span className={`mx-auto grid h-12 w-12 place-items-center rounded-full ${tone}`}>
        <Icon name={icon} className="h-6 w-6" />
      </span>
      <h1 className="mt-4 text-xl font-semibold">{title}</h1>
      <p className="mt-2 text-sm text-ink-500">{children}</p>
    </div>
  );
}
