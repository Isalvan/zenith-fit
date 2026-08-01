import { useState, useEffect } from 'react';
import { auth } from '../firebase';
import { onAuthStateChanged } from 'firebase/auth';

export const ALLOWED_UIDS = ['Oq53e0vHd1X6w9zEFPtd2NcwEaf2'];

export const useAuth = () => {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState(null);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      if (currentUser) {
        if (!ALLOWED_UIDS.includes(currentUser.uid)) {
          console.error('Unauthorized user in ZenithFit');
          try {
            const { deleteUser, signOut } = await import('firebase/auth');
            await deleteUser(currentUser);
            await signOut(auth);
          } catch (err) {
            console.error('Error deleting unauthorized user in ZenithFit:', err);
            const { signOut } = await import('firebase/auth');
            await signOut(auth);
          } finally {
            setUser(null);
            setAuthError('Aplicación privada. Este usuario no está autorizado.');
            setLoading(false);
          }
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
