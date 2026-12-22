import StatusBadge from '../components/StatusBadge';
import Spinner from '../components/Spinner';
import { useHealth } from '../hooks/useHealth';

// Phase 1 page: proves the React app can reach the Express API and that the API can
// reach MongoDB. Replaced by the full landing page in a later phase.
export default function SystemStatusPage() {
  const { health, error, loading, refresh } = useHealth();

  return (
    <section className="mx-auto max-w-2xl px-6 py-16">
      <h1 className="text-3xl font-semibold tracking-tight">MailFlow is being set up</h1>
      <p className="mt-2 text-ink-500">
        This page checks the connection between the frontend, the backend API and MongoDB.
      </p>

      <div className="mt-8 rounded-xl border border-ink-100 bg-surface p-6 shadow-sm">
        <div className="flex items-center justify-between">
          <h2 className="font-medium">System status</h2>
          <button
            type="button"
            onClick={refresh}
            disabled={loading}
            className="rounded-lg border border-ink-300 px-3 py-1.5 text-sm font-medium text-ink-700 hover:bg-ink-100 disabled:opacity-50"
          >
            Check again
          </button>
        </div>

        <div className="mt-6">
          {loading && <Spinner label="Checking services" />}

          {!loading && error && (
            <div className="rounded-lg bg-red-50 p-4 text-sm text-red-700">
              <p className="font-medium">Backend API unreachable</p>
              <p className="mt-1">{error}</p>
            </div>
          )}

          {!loading && health && (
            <dl className="divide-y divide-ink-100 text-sm">
              <Row label="Backend API">
                <StatusBadge tone="success">Online</StatusBadge>
              </Row>
              <Row label="MongoDB">
                <StatusBadge tone={health.database === 'connected' ? 'success' : 'danger'}>{health.database}</StatusBadge>
              </Row>
              <Row label="API uptime">{health.uptimeSeconds}s</Row>
              <Row label="Checked at">{new Date(health.timestamp).toLocaleString()}</Row>
            </dl>
          )}
        </div>
      </div>
    </section>
  );
}

function Row({ label, children }) {
  return (
    <div className="flex items-center justify-between py-3">
      <dt className="text-ink-500">{label}</dt>
      <dd className="font-medium text-ink-900">{children}</dd>
    </div>
  );
}
