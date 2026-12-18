import React, { createContext, useCallback, useContext, useMemo, useState } from 'react';
import { loginUser, signupUser } from '../api/auth';
import * as sessions from '../api/trainerSessions';
import * as trainers from '../api/trainers';
import { createDemo, restoreDemo } from '../api/demo';

const liveApi = { ...sessions, ...trainers };
const STORAGE_KEY = 'fitmarket_auth_user';

const RoleContext = createContext(null);

export const RoleProvider = ({ children }) => {
  const [demo, setDemo] = useState(restoreDemo);
  const [account, setAccount] = useState(() => {
    try {
      const parsed = JSON.parse(window.localStorage.getItem(STORAGE_KEY));
      return parsed && (parsed.role === 'client' || parsed.role === 'trainer') ? parsed : null;
    } catch (error) {
      return null;
    }
  });

  const persistUser = useCallback((nextUser) => {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(nextUser));
    setAccount(nextUser);
  }, []);

  const signup = useCallback(async (account) => {
    const nextUser = await signupUser(account);
    persistUser(nextUser);
    return nextUser;
  }, [persistUser]);

  const login = useCallback(async ({ email, password }) => {
    const nextUser = await loginUser({ email, password });
    persistUser(nextUser);
    return nextUser;
  }, [persistUser]);

  const startDemo = useCallback(() => setDemo(createDemo()), []);
  const switchDemoRole = useCallback(() => {
    setDemo(demo.selectRole(demo.user.role === 'client' ? 'trainer' : 'client'));
  }, [demo]);

  const clearRole = useCallback(() => {
    if (demo) {
      demo.exit();
      setDemo(null);
      return;
    }
    window.localStorage.removeItem(STORAGE_KEY);
    setAccount(null);
  }, [demo]);

  const user = demo?.user ?? account;

  const role = user?.role ?? null;
  const userId = user?.id ? Number(user.id) : null;

  const value = useMemo(
    () => ({
      role, user, userId, signup, login, clearRole,
      isDemo: Boolean(demo), startDemo, switchDemoRole, api: demo ? demo.api : liveApi,
    }),
    [role, user, userId, signup, login, clearRole, demo, startDemo, switchDemoRole],
  );

  return <RoleContext.Provider value={value}>{children}</RoleContext.Provider>;
};

export const useRole = () => {
  const ctx = useContext(RoleContext);
  if (!ctx) throw new Error('useRole must be used inside <RoleProvider>');
  return ctx;
};
