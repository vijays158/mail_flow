
3import { Routes, Route } from 'react-router-dom';
import PublicLayout from './layouts/PublicLayout';
import SystemStatusPage from './pages/SystemStatusPage';
import NotFoundPage from './pages/NotFoundPage';

// All routes live here. Phase 2 adds /login, /register and the protected /app/* dashboard routes.
export default function App() {
  return (
    <Routes>
      <Route element={<PublicLayout />}>
        <Route path="/" element={<SystemStatusPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}
