import { Routes, Route } from 'react-router-dom';
import PublicLayout from './layouts/PublicLayout';
import AuthLayout from './layouts/AuthLayout';
import DashboardLayout from './layouts/DashboardLayout';
import ProtectedRoute from './components/ProtectedRoute';
import GuestRoute from './components/GuestRoute';
import LandingPage from './pages/LandingPage';
import LoginPage from './pages/LoginPage';
import RegisterPage from './pages/RegisterPage';
import DashboardPage from './pages/DashboardPage';
import ContactsPage from './pages/ContactsPage';
import TemplatesPage from './pages/TemplatesPage';
import TemplateEditorPage from './pages/TemplateEditorPage';
import CampaignsPage from './pages/CampaignsPage';
import CampaignEditorPage from './pages/CampaignEditorPage';
import CampaignDetailPage from './pages/CampaignDetailPage';
import DeliveryLogsPage from './pages/DeliveryLogsPage';
import UnsubscribePage from './pages/UnsubscribePage';
import SystemStatusPage from './pages/SystemStatusPage';
import NotFoundPage from './pages/NotFoundPage';

// Route map:
//   /            landing page (public)
//   /login       \  only for guests; logged-in users are redirected to /app
//   /register    /
//   /app/*       protected dashboard area with the sidebar layout
//   /status      API + database health check
//   /unsubscribe/:token  public page reached from the link in campaign emails
export default function App() {
  return (
    <Routes>
      <Route element={<PublicLayout />}>
        <Route path="/" element={<LandingPage />} />
        <Route path="/status" element={<SystemStatusPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>

      {/* Reached from the link inside campaign emails; works logged in or not. */}
      <Route element={<AuthLayout />}>
        <Route path="/unsubscribe/:token" element={<UnsubscribePage />} />
      </Route>

      <Route element={<GuestRoute />}>
        <Route element={<AuthLayout />}>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
        </Route>
      </Route>

      <Route path="/app" element={<ProtectedRoute />}>
        <Route element={<DashboardLayout />}>
          <Route index element={<DashboardPage />} />
          <Route path="contacts" element={<ContactsPage />} />
          <Route path="templates" element={<TemplatesPage />} />
          <Route path="templates/new" element={<TemplateEditorPage />} />
          <Route path="templates/:id" element={<TemplateEditorPage />} />
          <Route path="campaigns" element={<CampaignsPage />} />
          <Route path="campaigns/new" element={<CampaignEditorPage />} />
          <Route path="campaigns/:id/edit" element={<CampaignEditorPage />} />
          <Route path="campaigns/:id" element={<CampaignDetailPage />} />
          <Route path="logs" element={<DeliveryLogsPage />} />
        </Route>
      </Route>
    </Routes>
  );
}
