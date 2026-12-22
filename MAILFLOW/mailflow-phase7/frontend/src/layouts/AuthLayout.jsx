import { Outlet } from 'react-router-dom';
import Logo from '../components/Logo';

// Centered card layout for the login and register pages.
export default function AuthLayout() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-canvas px-4 py-12">
      <Logo />
      <div className="mt-8 w-full max-w-sm rounded-2xl border border-ink-100 bg-surface p-8 shadow-sm">
        <Outlet />
      </div>
    </div>
  );
}
