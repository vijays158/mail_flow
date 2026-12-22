import { Outlet } from 'react-router-dom';
import Logo from '../components/Logo';

// Layout for public pages (landing, login, register). The dashboard gets its own
// sidebar layout in Phase 2.
export default function PublicLayout() {
  return (
    <div className="flex min-h-screen flex-col">
      <header className="border-b border-ink-100 bg-surface">
        <div className="mx-auto flex h-16 max-w-6xl items-center px-6">
          <Logo />
        </div>
      </header>
      <main className="flex-1">
        <Outlet />
      </main>
      <footer className="border-t border-ink-100 py-6 text-center text-sm text-ink-500">
        MailFlow · Email campaign and newsletter management
      </footer>
    </div>
  );
}
