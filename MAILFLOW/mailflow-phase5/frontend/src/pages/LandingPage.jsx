import { Link } from 'react-router-dom';
import Icon from '../components/Icon';
import { useAuth } from '../hooks/useAuth';

const FEATURES = [
  { icon: 'users', title: 'Contact management', text: 'Add contacts one by one or import a CSV. Organise them with tags and respect unsubscribes automatically.' },
  { icon: 'template', title: 'Personalised templates', text: 'Write reusable emails with {{name}} and {{email}} placeholders, and see a live preview as you type.' },
  { icon: 'send', title: 'Campaigns', text: 'Pick a template and an audience, then send now, schedule for later or save a draft.' },
  { icon: 'clock', title: 'Reliable scheduling', text: 'Scheduled campaigns are stored in the database, so they still go out after a server restart, and never twice.' },
  { icon: 'logs', title: 'Delivery logs', text: 'A log entry for every recipient: sent, failed with the reason, or opened.' },
  { icon: 'chart', title: 'Honest analytics', text: 'Campaign performance from real data, with SMTP acceptance and opens shown separately.' },
];

const STEPS = [
  { title: 'Add your contacts', text: 'Import a CSV or add people manually, and tag them by group.' },
  { title: 'Write a template', text: 'Compose your email once and personalise it with placeholders.' },
  { title: 'Create a campaign', text: 'Choose the template and recipients, preview, then send or schedule.' },
  { title: 'Track delivery', text: 'Follow every email in the delivery logs and analytics.' },
];

export default function LandingPage() {
  const { status } = useAuth();
  const loggedIn = status === 'authenticated';

  return (
    <>
      {/* Hero */}
      <section className="relative overflow-hidden">
        <div className="absolute inset-0 -z-10 bg-[radial-gradient(ellipse_at_top,var(--color-brand-50),transparent_60%)]" />
        <div className="mx-auto grid max-w-6xl items-center gap-12 px-6 py-20 lg:grid-cols-2 lg:py-28">
          <div>
            <span className="inline-flex items-center rounded-full bg-brand-50 px-3 py-1 text-xs font-medium text-brand-700 ring-1 ring-brand-100">
              Email campaigns made simple
            </span>
            <h1 className="mt-5 text-4xl font-semibold tracking-tight text-ink-900 sm:text-5xl">
              Send newsletters your audience actually reads
            </h1>
            <p className="mt-5 max-w-xl text-lg text-ink-500">
              MailFlow helps college clubs, small businesses and community groups manage contacts, write personalised emails and
              track every delivery, all in one place.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link
                to={loggedIn ? '/app' : '/register'}
                className="inline-flex h-12 items-center gap-2 rounded-lg bg-brand-600 px-6 font-medium text-white hover:bg-brand-700"
              >
                {loggedIn ? 'Go to dashboard' : 'Get started free'}
                <Icon name="arrowRight" className="h-4 w-4" />
              </Link>
              {!loggedIn && (
                <Link
                  to="/login"
                  className="inline-flex h-12 items-center rounded-lg px-6 font-medium text-ink-700 ring-1 ring-ink-300 hover:bg-ink-100"
                >
                  Log in
                </Link>
              )}
            </div>
          </div>

          <EmailPreviewIllustration />
        </div>
      </section>

      {/* Features */}
      <section id="features" className="scroll-mt-16 border-t border-ink-100 bg-canvas py-20">
        <div className="mx-auto max-w-6xl px-6">
          <h2 className="text-3xl font-semibold tracking-tight">Everything you need to run email campaigns</h2>
          <p className="mt-3 max-w-2xl text-ink-500">From your first contact list to campaign analytics, without the complexity of enterprise tools.</p>
          <div className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map((f) => (
              <div key={f.title} className="rounded-xl border border-ink-100 bg-surface p-6">
                <span className="grid h-10 w-10 place-items-center rounded-lg bg-brand-50 text-brand-600">
                  <Icon name={f.icon} />
                </span>
                <h3 className="mt-4 font-semibold">{f.title}</h3>
                <p className="mt-2 text-sm leading-6 text-ink-500">{f.text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* How it works */}
      <section id="how-it-works" className="scroll-mt-16 py-20">
        <div className="mx-auto max-w-6xl px-6">
          <h2 className="text-3xl font-semibold tracking-tight">How it works</h2>
          <ol className="mt-12 grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
            {STEPS.map((step, i) => (
              <li key={step.title}>
                <span className="grid h-9 w-9 place-items-center rounded-full bg-brand-600 text-sm font-semibold text-white">{i + 1}</span>
                <h3 className="mt-4 font-semibold">{step.title}</h3>
                <p className="mt-2 text-sm leading-6 text-ink-500">{step.text}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* Call to action */}
      <section className="px-6 pb-20">
        <div className="mx-auto max-w-6xl rounded-2xl bg-ink-900 px-8 py-14 text-center">
          <h2 className="text-3xl font-semibold tracking-tight text-white">Ready to send your first campaign?</h2>
          <p className="mx-auto mt-3 max-w-xl text-ink-300">Create a free account and have your first newsletter ready in minutes.</p>
          <Link
            to={loggedIn ? '/app' : '/register'}
            className="mt-8 inline-flex h-12 items-center rounded-lg bg-white px-6 font-medium text-ink-900 hover:bg-ink-100"
          >
            {loggedIn ? 'Go to dashboard' : 'Create your account'}
          </Link>
        </div>
      </section>
    </>
  );
}

// Decorative illustration of a personalised email. It shows how placeholders work;
// it is not real data.
function EmailPreviewIllustration() {
  return (
    <div className="relative mx-auto w-full max-w-md" aria-hidden="true">
      <div className="rounded-2xl border border-ink-100 bg-surface p-6 shadow-xl shadow-brand-600/5">
        <div className="flex items-center gap-2 border-b border-ink-100 pb-4">
          <span className="grid h-8 w-8 place-items-center rounded-full bg-brand-100 text-brand-700">
            <Icon name="mail" className="h-4 w-4" />
          </span>
          <div className="text-sm">
            <p className="font-medium">You're invited: Tech Fest 2026</p>
            <p className="text-ink-500">To: priya@example.com</p>
          </div>
        </div>
        <div className="space-y-3 pt-4 text-sm leading-6 text-ink-700">
          <p>
            Hello <mark className="rounded bg-brand-50 px-1 text-brand-700">{'{{name}}'}</mark>,
          </p>
          <p>We are excited to invite you to our upcoming event!</p>
          <p>
            Regards,
            <br />
            MailFlow Team
          </p>
        </div>
      </div>
      <div className="absolute -right-4 -bottom-6 rounded-xl border border-ink-100 bg-surface px-4 py-3 text-sm shadow-lg">
        <p className="text-ink-500">Becomes</p>
        <p className="font-medium">Hello Priya,</p>
      </div>
    </div>
  );
}
