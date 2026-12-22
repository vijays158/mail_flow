import { useAuth } from '../hooks/useAuth';

// Phase 2 dashboard: confirms the protected area works.
// Real statistics from MongoDB (contacts, campaigns, sent/failed/opened) arrive in Phase 8;
// until then nothing here pretends to be data.
export default function DashboardPage() {
  const { user } = useAuth();

  return (
    <div>
      <h1 className="text-2xl font-semibold tracking-tight">Welcome, {user.name}</h1>
      <p className="mt-1 text-ink-500">This is your MailFlow workspace.</p>

      <div className="mt-8 rounded-xl border border-ink-100 bg-surface p-6 shadow-sm">
        <h2 className="font-medium">Your account</h2>
        <dl className="mt-4 grid gap-4 text-sm sm:grid-cols-3">
          <div>
            <dt className="text-ink-500">Name</dt>
            <dd className="mt-1 font-medium">{user.name}</dd>
          </div>
          <div>
            <dt className="text-ink-500">Email</dt>
            <dd className="mt-1 font-medium">{user.email}</dd>
          </div>
          <div>
            <dt className="text-ink-500">Member since</dt>
            <dd className="mt-1 font-medium">{new Date(user.createdAt).toLocaleDateString()}</dd>
          </div>
        </dl>
      </div>
    </div>
  );
}
