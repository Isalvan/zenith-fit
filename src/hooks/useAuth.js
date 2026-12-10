import { useState, useEffect } from 'react';
import { auth } from '../firebase';
import { onAuthStateChanged } from 'firebase/auth';

import { ALLOWED_EMAILS } from '../shared/allowedUsers';
import { isApiMode } from '../data/source';
import { ensureZenithAccess, onApiSessionChange, refreshApiSession, logoutApi } from '../data/api/session';
import { ApiError, apiErrorMessage, getApiSessionRevision } from '../data/api/client';

/** Lee y quita de la URL el resultado del inicio de sesión con Google (?google=...). */
function consumeGoogleReturn() {
  try {
    const url = new URL(window.location.href);
    const value = url.searchParams.get('google');
    if (value === null) return null;
    url.searchParams.delete('google');
    window.history.replaceState(null, '', url.pathname + url.search + url.hash);
    return value;
  } catch {
    return null;
  }
}

/** Sesión contra aether-backend: cookies de Sanctum en vez de Firebase Auth. */
const useApiAuth = () => {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState(null);

  useEffect(() => {
    let cancelled = false;
    const googleResult = consumeGoogleReturn();
    if (googleResult && googleResult !== 'ok' && googleResult !== 'success') {
      setAuthError('No se pudo entrar con Google. Comprueba que tu cuenta está invitada en el backend.');
    }
    const unsubscribe = onApiSessionChange(async (current) => {
      if (cancelled) return;
      const revision = getApiSessionRevision();
      const isCurrent = () => !cancelled && revision === getApiSessionRevision();
      if (!current) {
        setUser(null);
        setLoading(false);
        return;
      }
      setUser((previous) => previous?.uid === current.uid ? previous : null);
      try {
        await ensureZenithAccess();
        if (!isCurrent()) return;
        setUser(current);
        setAuthError(null);
      } catch (error) {
        if (!isCurrent()) return;
        console.error('Zenith no está disponible para esta cuenta', error);
        setAuthError(error instanceof ApiError && error.status === 403
          ? 'Zenith no está concedido a esta cuenta en el backend.'
          : apiErrorMessage(error, 'No se pudo comprobar el acceso a Zenith.'));
        await logoutApi().catch(() => {});
        if (isCurrent()) setUser(null);
      } finally {
        if (isCurrent()) setLoading(false);
      }
    });
    refreshApiSession().catch((error) => {
      if (cancelled) return;
      console.error('No se pudo contactar con el backend', error);
      setAuthError('No se pudo contactar con el backend. ¿Está arrancado?');
      setLoading(false);
    });
    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, []);

  return { user, loading, authError };
};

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

const useFirebaseAuth = () => {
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

// La fuente no cambia durante la vida de la página, así que el hook elegido es estable.
export const useAuth = isApiMode() ? useApiAuth : useFirebaseAuth;
