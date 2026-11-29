/**
 * Usuario en sesión, sea cual sea la fuente de datos.
 *
 * `authSession.currentUser` sustituye a `auth.currentUser` de Firebase en el código
 * que no debe saber de dónde salen los datos. Con Firestore delega en Firebase
 * Auth; con la API, en la sesión de aether-backend.
 */
import { onAuthStateChanged } from 'firebase/auth';
import { auth } from '../firebase';
import { isApiMode } from './source';
import { getApiUser, onApiSessionChange } from './api/session';

export const authSession = {
  get currentUser() {
    return isApiMode() ? getApiUser() : auth.currentUser;
  },
};

export const currentUid = () => authSession.currentUser?.uid ?? null;

/** Igual que onAuthStateChanged: llama con el usuario (o null) y devuelve la baja. */
export function onSessionChange(listener) {
  if (isApiMode()) return onApiSessionChange(listener);
  return onAuthStateChanged(auth, listener);
}
