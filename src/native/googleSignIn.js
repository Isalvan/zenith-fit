import { GoogleAuthProvider, signInWithCredential, signInWithPopup } from 'firebase/auth';
import { isNativeApp } from './platform';

/**
 * Login con Google en web y en la app. Google bloquea su página de acceso dentro de un WebView,
 * así que la app pide el token a Android (Credential Manager) y se lo pasa al SDK web de Firebase,
 * que sigue llevando la sesión igual que en la web. Mismo enfoque que la app de Flowt.
 */
export async function signInWithGoogle(auth, provider) {
    if (!isNativeApp()) return signInWithPopup(auth, provider);
    const { FirebaseAuthentication } = await import('@capacitor-firebase/authentication');
    const result = await FirebaseAuthentication.signInWithGoogle();
    const idToken = result.credential?.idToken;
    if (!idToken) throw new Error('Google no ha devuelto credenciales.');
    return signInWithCredential(auth, GoogleAuthProvider.credential(idToken));
}

/** Olvida también la cuenta de Google del móvil, para poder elegir otra al volver a entrar. */
export async function signOutOfGoogle() {
    if (!isNativeApp()) return;
    const { FirebaseAuthentication } = await import('@capacitor-firebase/authentication');
    await FirebaseAuthentication.signOut().catch(() => undefined);
}

/**
 * Solo en la app: pide a Android un ID token de Google sin pasar por Firebase. En modo API lo
 * comprueba aether-backend en POST /api/v1/auth/google/id-token (Google bloquea su página dentro del WebView).
 */
export async function nativeGoogleIdToken() {
    const { FirebaseAuthentication } = await import('@capacitor-firebase/authentication');
    const result = await FirebaseAuthentication.signInWithGoogle();
    const idToken = result.credential?.idToken;
    if (!idToken) throw new Error('Google no ha devuelto credenciales.');
    return idToken;
}
