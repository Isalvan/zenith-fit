import { signOut } from 'firebase/auth';
import { signOutOfGoogle } from '../native/googleSignIn';
import { terminate, clearIndexedDbPersistence } from 'firebase/firestore';
import { auth, db } from '../firebase';
import { DATA_SOURCE_KEY, isApiMode } from '../data/source';
import { logoutApi } from '../data/api/session';

// Borra el almacenamiento local pero conserva la fuente de datos elegida.
function clearLocalStorageKeepingSource() {
  let source = null;
  try { source = localStorage.getItem(DATA_SOURCE_KEY); } catch { /* Ignorar */ }
  localStorage.clear();
  if (source) {
    try { localStorage.setItem(DATA_SOURCE_KEY, source); } catch { /* Ignorar */ }
  }
}

const AUTH_CHANNEL_NAME = 'zenith_auth_channel';

/**
 * Suscribe un listener a BroadcastChannel para sincronizar el cierre de sesión
 * y la limpieza de caché entre múltiples pestañas.
 * @param {Function} onLogoutCallback - Función a ejecutar en pestañas secundarias al recibir orden de logout.
 * @returns {Function} Función para cancelar la suscripción.
 */
export function setupLogoutListener(onLogoutCallback) {
  if (typeof BroadcastChannel === 'undefined') {
    return () => {};
  }

  const bc = new BroadcastChannel(AUTH_CHANNEL_NAME);

  const handleMessage = async (event) => {
    if (event.data && event.data.type === 'LOGOUT_AND_CLEAR') {
      try {
        await terminate(db).catch(() => {});
      } catch (err) {
        console.warn('Error terminando Firestore en pestaña secundaria:', err);
      }
      try {
        clearLocalStorageKeepingSource();
        sessionStorage.clear();
      } catch {
        // Ignorar
      }
      if (typeof onLogoutCallback === 'function') {
        onLogoutCallback(event.data);
      } else {
        window.location.reload();
      }
    }
  };

  bc.onmessage = handleMessage;
  if (bc.addEventListener) {
    bc.addEventListener('message', handleMessage);
  }

  return () => {
    try {
      if (bc.removeEventListener) {
        bc.removeEventListener('message', handleMessage);
      }
      bc.close();
    } catch {
      // Ignorar
    }
  };
}

/**
 * Ejecuta el cierre de sesión seguro con opción de borrado completo de IndexedDB y almacenamiento local.
 * Maneja el ciclo de vida de Firestore (terminate + clearIndexedDbPersistence) para evitar corrupción de datos.
 *
 * @param {Object} options
 * @param {boolean} [options.forceWipe=false] - Si es true, borra IndexedDB y todo el almacenamiento local.
 * @returns {Promise<{ success: boolean, indexedDbCleared: boolean, warningMessage: string | null, errorMessage?: string }>}
 */
export async function logoutAndClearData({ forceWipe = false } = {}) {
  let indexedDbCleared = false;
  let warningMessage = null;
  const apiMode = isApiMode();

  // En API, el servidor debe confirmar el cierre antes de limpiar o avisar a otras pestañas.
  if (apiMode) {
    try {
      await logoutApi();
    } catch (err) {
      console.warn('Error al cerrar la sesión:', err);
      return {
        success: false,
        indexedDbCleared,
        warningMessage,
        errorMessage: 'No se pudo cerrar la sesión. Comprueba tu conexión e inténtalo de nuevo.',
      };
    }
  }

  // Notificar a otras pestañas para que liberen conexiones
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      const bc = new BroadcastChannel(AUTH_CHANNEL_NAME);
      bc.postMessage({ type: 'LOGOUT_AND_CLEAR', forceWipe });
      bc.close();
    }
  } catch (err) {
    console.warn('Error enviando señal broadcast de logout:', err);
  }

  if (!apiMode) {
    try {
      await signOut(auth);
    } catch (err) {
      console.warn('Error al cerrar la sesión:', err);
    }
  }
  // En la app Android, olvida también la cuenta de Google del móvil.
  await signOutOfGoogle();

  // Borrar localStorage y sessionStorage (borra drafts, presets, etc.)
  try {
    clearLocalStorageKeepingSource();
    sessionStorage.clear();
  } catch (err) {
    console.warn('Error al borrar almacenamiento local:', err);
  }

  // Si se solicitó wipe o dispositivo compartido, terminar SDK e intentar borrar IndexedDB
  if (forceWipe) {
    try {
      await terminate(db);
    } catch (err) {
      console.warn('Error o warning al terminar Firestore db:', err);
    }

    try {
      await clearIndexedDbPersistence(db);
      indexedDbCleared = true;
    } catch (err) {
      console.warn('clearIndexedDbPersistence error:', err);
      if (err && err.code === 'failed-precondition') {
        warningMessage = 'Hay múltiples pestañas abiertas de Zenith Fit. Por favor, ciérralas para borrar completamente la caché de IndexedDB.';
      } else {
        warningMessage = 'No se pudo limpiar la caché de IndexedDB en este dispositivo.';
      }
    }
  }

  return {
    success: true,
    indexedDbCleared,
    warningMessage
  };
}
