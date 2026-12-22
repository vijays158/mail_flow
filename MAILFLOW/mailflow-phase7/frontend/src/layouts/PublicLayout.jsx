import { Link, Outlet } from 'react-router-dom';
import Logo from '../components/Logo';
import { useAuth } from '../hooks/useAuth';

const linkClass = 'rounded-lg px-3 py-2 text-sm font-medium text-ink-700 hover:bg-ink-100';

// Layout for public pages (landing, status, 404): top navigation and footer.
export default function PublicLayout() {
  const { status } = useAuth();

  return (
    <div className="flex min-h-screen flex-col bg-surface">
      <header className="sticky top-0 z-30 border-b border-ink-100 bg-surface/90 backdrop-blur">
        <nav className="mx-auto flex h-16 max-w-6xl items-center justify-between px-6">
          <Logo />
          <div className="flex items-center gap-1">
            <a href="/#features" className={`${linkClass} hidden sm:inline-block`}>
              Features
            </a>
            <a href="/#how-it-works" className={`${linkClass} hidden sm:inline-block`}>
              How it works
            </a>
            {status === 'authenticated' ? (
              <Link to="/app" className="ml-2 rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700">
                Go to dashboard
              </Link>
            ) : (
              <>
                <Link to="/login" className={linkClass}>
                  Log in
                </Link>
                <Link to="/register" className="ml-2 rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700">
                  Get started
                </Link>
              </>
            )}
          </div>
        </nav>
      </header>

      <main className="flex-1">
        <Outlet />
      </main>

      <footer className="border-t border-ink-100 bg-canvas">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-6 py-8 text-sm text-ink-500 sm:flex-row">
          <Logo />
          <p>Email campaigns and newsletters for clubs, small businesses and communities.</p>
          <Link to="/status" className="hover:text-ink-900">
            System status
          </Link>
        </div>
      </footer>
    </div>
  );
}
