import React from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { useAuth } from './context/AuthContext';

import Navbar        from './components/Shared/Navbar';
import Footer        from './components/Shared/Footer';
import Spinner       from './components/Shared/Spinner';

// Pages
import Home          from './pages/Home';
import Login, { Recovery }         from './pages/Login';
import Register      from './pages/Register';
import AdminLogin    from './pages/AdminLogin';
import Dashboard     from './pages/Dashboard';
import IssueList     from './pages/IssueList';
import IssueDetail   from './pages/IssueDetail';
import ReportIssue   from './pages/ReportIssue';
import CommunityList from './pages/CommunityList';
import CommunityDetail from './pages/CommunityDetail';
import CreateCommunity from './pages/CreateCommunity';
import Leaderboard   from './pages/Leaderboard';
import Profile       from './pages/Profile';
import Settings      from './pages/Settings';
import NGODashboard  from './pages/NGODashboard';
import AdminPanel    from './pages/AdminPanel';
import NotFound      from './pages/NotFound';

const PrivateRoute = ({ children, roles }) => {
  const { user, loading } = useAuth();
  if (loading) return <Spinner />;
  if (!user)   return <Navigate to="/login" replace />;
  if (roles && !roles.includes(user.role)) return <Navigate to="/dashboard" replace />;
  return children;
};

const PublicRoute = ({ children }) => {
  const { user, loading } = useAuth();
  if (loading) return <Spinner />;
  if (user)    return <Navigate to="/dashboard" replace />;
  return children;
};

export default function App() {
  const { loading } = useAuth();
  if (loading) return <Spinner fullPage />;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', minHeight: '100vh' }}>
      <Navbar />
      <main style={{ flex: 1 }}>
        <Routes>
          {/* Public */}
          <Route path="/"            element={<Home />} />
          <Route path="/login"       element={<PublicRoute><Login /></PublicRoute>} />
          <Route path="/register"    element={<PublicRoute><Register /></PublicRoute>} />
          <Route path="/admin-login" element={<AdminLogin />} />
          <Route path="/issues"      element={<IssueList />} />
          <Route path="/issues/:id"  element={<IssueDetail />} />
          <Route path="/communities" element={<CommunityList />} />
          <Route path="/communities/:id" element={<CommunityDetail />} />
          <Route path="/leaderboard" element={<Leaderboard />} />

          {process.env.REACT_APP_CLOUDFLARE === 'true' && <>
            <Route path="/forgot-password" element={<Recovery />} />
            <Route path="/reset-password" element={<Recovery reset />} />
          </>}
          {/* Protected */}
          <Route path="/dashboard"   element={<PrivateRoute><Dashboard /></PrivateRoute>} />
          <Route path="/settings"    element={<PrivateRoute><Settings /></PrivateRoute>} />
          <Route path="/report"      element={<PrivateRoute><ReportIssue /></PrivateRoute>} />
          <Route path="/communities/new" element={<PrivateRoute><CreateCommunity /></PrivateRoute>} />
          <Route path="/profile"     element={<PrivateRoute><Profile /></PrivateRoute>} />
          <Route path="/profile/:id" element={<Profile />} />
          <Route path="/ngo"         element={<PrivateRoute roles={['ngo','platform_admin']}><NGODashboard /></PrivateRoute>} />
          <Route path="/admin"       element={<PrivateRoute roles={['platform_admin']}><AdminPanel /></PrivateRoute>} />

          <Route path="*" element={<NotFound />} />
        </Routes>
      </main>
      <Footer />
    </div>
  );
}
