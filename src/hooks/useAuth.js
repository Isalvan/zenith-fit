import { useState, useEffect } from 'react';
import { auth, db } from '../firebase';
import { onAuthStateChanged } from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';

/**
 * Mirrors the provider checks in firestore.rules: only verified Google accounts.
 * The allowlist itself lives in Firestore (config/access) and is never shipped in
 * the public bundle; see hasAppAccess.
 */
export const isAuthorizedUser = (user) => !!user
  && !!user.email
  && user.emailVerified === true
  && Array.isArray(user.providerData)
  && user.providerData.some(p => p?.providerId === 'google.com');

/**
 * Asks Firestore whether this account is on the allowlist: reading the user's own
 * profile only passes the rules when the email is in config/access. A permission
 * error means "not allowed"; any other error (offline, timeout) keeps the session,
 * because the rules still block every read and write server-side.
 */
export const hasAppAccess = async (user) => {
  if (!isAuthorizedUser(user)) return false;
  try {
    await getDoc(doc(db, 'users', user.uid));
    return true;
  } catch (err) {
    return err?.code !== 'permission-denied';
  }
};

const UNAUTHORIZED_MESSAGE = 'Aplicación privada. Este usuario no está autorizado.';

export const useAuth = () => {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState(null);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      if (currentUser) {
        if (!(await hasAppAccess(currentUser))) {
          console.error('Unauthorized user in ZenithFit');
          const { signOut } = await import('firebase/auth');
          await signOut(auth);
          setUser(null);
          setAuthError(UNAUTHORIZED_MESSAGE);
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
