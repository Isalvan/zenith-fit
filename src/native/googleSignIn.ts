/**
 * Solo en la app: Google bloquea su página de acceso dentro de un WebView, así que Android
 * (Credential Manager, plugin nativo de @capacitor-firebase/authentication con skipNativeAuth) da un
 * ID token de Google que aether-backend comprueba en POST /api/v1/auth/google/id-token.
 * Se registra solo la parte nativa: la web no usa Firebase y no debe cargar su SDK.
 */
import { registerPlugin } from '@capacitor/core'

interface FirebaseAuthentication {
  signInWithGoogle(): Promise<{ credential?: { idToken?: string } }>
  signOut(): Promise<void>
}
const plugin = registerPlugin<FirebaseAuthentication>('FirebaseAuthentication')

export async function nativeGoogleIdToken() {
  const result = await plugin.signInWithGoogle()
  const idToken = result.credential?.idToken
  if (!idToken) throw new Error('Google no ha devuelto credenciales.')
  return idToken
}

/** Olvida también la cuenta de Google del móvil, para poder elegir otra al volver a entrar. */
export async function signOutOfGoogle() {
  await plugin.signOut().catch(() => undefined)
}
