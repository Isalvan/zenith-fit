import { useState, useEffect } from 'react';
import { auth } from '../firebase';
import { onAuthStateChanged } from 'firebase/auth';

import { ALLOWED_EMAILS } from '../shared/allowedUsers';

export { ALLOWED_EMAILS };

/**
 * Mirrors firestore.rules: only verified Google accounts on the allowlist.
 * (The real enforcement is server-side; this just avoids a half-working session.)
 */
export const isAuthorizedUser = (user) => !!user
  && !!user.email
  && ALLOWED_EMAILS.includes(user.email)
  && user.emailVerified === true
  && Array.isArray(user.providerData)
  && user.providerData.some(p => p?.providerId === 'google.com');

export const useAuth = () => {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState(null);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      if (currentUser) {
        if (!isAuthorizedUser(currentUser)) {
          console.error('Unauthorized user in ZenithFit');
          const { signOut } = await import('firebase/auth');
          await signOut(auth);
          setUser(null);
          setAuthError('Aplicación privada. Este usuario no está autorizado.');
          setLoading(false);
          return;
        }
        setUser(currentUser);
        setAuthError(null);
      } else {
        setUser(null);
      }
      setLoading(false);
    });
    return unsubscribe;
  }, []);

  return { user, loading, authError };
};
