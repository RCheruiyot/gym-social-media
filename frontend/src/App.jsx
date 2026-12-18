import React from 'react';
import { Link, Navigate, NavLink, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import RequireRole from './auth/RequireRole';
import { useRole } from './auth/RoleContext';
import ClientDashboardPage from './pages/ClientDashboardPage';
import FindTrainerPage from './pages/FindTrainerPage';
import LandingPage from './pages/LandingPage';
import SessionsPage from './pages/SessionsPage';
import SignupPage from './pages/SignupPage';
import TrainerDashboardPage from './pages/TrainerDashboardPage';
import './styles.css';
import { Button, Flex, Heading, Text } from '@radix-ui/themes';

const App = () => {
  const { role, clearRole, isDemo, startDemo, switchDemoRole } = useRole();
  const location = useLocation();
  const navigate = useNavigate();
  const trainerTab = new URLSearchParams(location.search).get('tab') || 'schedule';
  const isTrainerDashboardPage = location.pathname === '/trainer';

  if (location.pathname === '/') {
    return role ? <Navigate to={role === 'client' ? '/client' : '/trainer'} replace /> : <LandingPage startDemo={startDemo} />;
  }

  return (
    <main className="app-shell">
      <header className="app-topbar" data-role={role}>
        <Flex align="center" className="app-brand">
          <Heading><Link className="brand-link" to="/">FitMarket</Link></Heading>
        </Flex>
        <nav className="app-nav" hidden={!role}>
          {role === 'client' ? (
            <>
              <NavLink to="/client" end className={({ isActive }) => (isActive ? 'active-link' : '')}>
                <Text>Dashboard</Text>
              </NavLink>
              <NavLink to="/client/find-trainer" className={({ isActive }) => (isActive ? 'active-link' : '')}>
                <Text>Find Trainer</Text>
              </NavLink>
              <NavLink to="/client/sessions" className={({ isActive }) => (isActive ? 'active-link' : '')}>
                <Text>My Sessions</Text>
              </NavLink>
            </>
          ) : null}
          {role === 'trainer' ? (
            <>
              <Link to="/trainer?tab=schedule" className={isTrainerDashboardPage && trainerTab === 'schedule' ? 'active-link' : ''}>
                <Text>Clients</Text>
              </Link>
              <Link to="/trainer?tab=plans" className={isTrainerDashboardPage && trainerTab === 'plans' ? 'active-link' : ''}>
                <Text>Programs</Text>
              </Link>
              <Link to="/trainer?tab=earnings" className={isTrainerDashboardPage && trainerTab === 'earnings' ? 'active-link' : ''}>
                <Text>Payments</Text>
              </Link>
              <Link to="/trainer?tab=profile" className={isTrainerDashboardPage && trainerTab === 'profile' ? 'active-link' : ''}>
                <Text>Profile</Text>
              </Link>
            </>
          ) : null}
        </nav>
        <div className="app-topbar-actions">
          {role ? (
            <Button
              type="button"
              variant="soft"
              onClick={() => {
                clearRole();
                navigate('/');
              }}
            >
              {isDemo ? 'Exit demo' : 'Log out'}
            </Button>
          ) : null}
        </div>
      </header>

      {isDemo && (
        <Flex align="center" justify="between" gap="3" wrap="wrap" mb="4" className="demo-banner">
          <Text size="2">
            <strong>{role === 'client' ? 'Client' : 'Trainer'} demo</strong> · Sample data resets when you exit.
          </Text>
          <Button type="button" size="2" variant="outline" onClick={switchDemoRole}>
            Switch to {role === 'client' ? 'trainer' : 'client'}
          </Button>
        </Flex>
      )}

      <Routes>
        <Route path="/login" element={<SignupPage mode="login" />} />
        <Route path="/signup" element={<SignupPage mode="signup" />} />
        <Route
          path="/client"
          element={
            <RequireRole allowedRole="client">
              <ClientDashboardPage />
            </RequireRole>
          }
        />
        <Route
          path="/client/find-trainer"
          element={
            <RequireRole allowedRole="client">
              <FindTrainerPage />
            </RequireRole>
          }
        />
        <Route
          path="/client/sessions"
          element={
            <RequireRole allowedRole="client">
              <SessionsPage />
            </RequireRole>
          }
        />
        <Route
          path="/trainer"
          element={
            <RequireRole allowedRole="trainer">
              <TrainerDashboardPage />
            </RequireRole>
          }
        />
        <Route
          path="/trainer/schedule"
          element={
            <RequireRole allowedRole="trainer">
              <SessionsPage />
            </RequireRole>
          }
        />
      </Routes>
    </main>
  );
};

export default App;
