import { useEffect, useState } from 'react';
import { api } from './api';
import { AuthContext } from './auth';

export function AuthProvider({ children }) {
  const [status, setStatus] = useState('loading'); // loading | in | out
  useEffect(() => {
    // /auth/me returns 401 when signed out. Other failures (500, network) are left to each page to report.
    api('/auth/me')
      .then(() => setStatus('in'))
      .catch((err) => setStatus(err.status === 401 ? 'out' : 'in'));
  }, []);
  return <AuthContext.Provider value={{ status }}>{children}</AuthContext.Provider>;
}
