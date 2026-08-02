import { useState, useEffect } from 'react';
import { auth } from '../firebase';
import { onAuthStateChanged } from 'firebase/auth';

export const ALLOWED_EMAILS = ['aberodiag@gmail.com', 'isalvan12345@gmail.com'];

export const useAuth = () => {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState(null);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      if (currentUser) {
        if (!currentUser.email || !ALLOWED_EMAILS.includes(currentUser.email)) {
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
