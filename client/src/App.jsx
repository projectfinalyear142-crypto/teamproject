import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { useAuth } from './context/AuthContext';
import AppShell from './components/AppShell';
import { LoadingState } from './components/UI';
import Landing from './pages/Landing';
import AuthPage from './pages/AuthPage';
import Dashboard from './pages/Dashboard';
import RequestsPage from './pages/RequestsPage';
import RequestDetailPage from './pages/RequestDetailPage';
import MyActivityPage from './pages/MyActivityPage';
import ResourcesPage from './pages/ResourcesPage';
import ResourceDetailPage from './pages/ResourceDetailPage';
import MessagesPage from './pages/MessagesPage';
import ProfilePage from './pages/ProfilePage';
import MemberProfilePage from './pages/MemberProfilePage';
import AdminPage from './pages/AdminPage';

function ProtectedLayout() {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) return <div className="full-page-loading"><LoadingState label="Setting up your workspace…" /></div>;
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  return <AppShell />;
}

function PublicAuth({ mode }) {
  const { user, loading } = useAuth();
  if (loading) return <div className="full-page-loading"><LoadingState label="Loading HelpGrid…" /></div>;
  if (user) return <Navigate to="/app" replace />;
  return <AuthPage mode={mode} />;
}

function AdminRoute() {
  const { user } = useAuth();
  return user?.role === 'admin' ? <AdminPage /> : <Navigate to="/app" replace />;
}

export default function App() {
  return <Routes>
    <Route path="/" element={<Landing />} />
    <Route path="/login" element={<PublicAuth mode="login" />} />
    <Route path="/register" element={<PublicAuth mode="register" />} />
    <Route element={<ProtectedLayout />}>
      <Route path="/app" element={<Dashboard />} />
      <Route path="/app/requests" element={<RequestsPage />} />
      <Route path="/app/requests/:id" element={<RequestDetailPage />} />
      <Route path="/app/activity" element={<MyActivityPage />} />
      <Route path="/app/my-requests" element={<MyActivityPage />} />
      <Route path="/app/resources" element={<ResourcesPage />} />
      <Route path="/app/resources/:id" element={<ResourceDetailPage />} />
      <Route path="/app/messages" element={<MessagesPage />} />
      <Route path="/app/profile" element={<ProfilePage />} />
      <Route path="/app/members/:id" element={<MemberProfilePage />} />
      <Route path="/app/admin" element={<AdminRoute />} />
    </Route>
    <Route path="*" element={<Navigate to="/" replace />} />
  </Routes>;
}
