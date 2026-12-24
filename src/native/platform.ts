import { Capacitor } from '@capacitor/core'

/** true dentro de la app Android (Capacitor); false en cualquier navegador o PWA. */
export const isNativeApp = () => Capacitor.isNativePlatform()

/** true si Zenith se ha abierto dentro de la app Aether, que carga la web publicada y no una copia del APK. */
export const insideAether = () => navigator.userAgent.includes('AetherApp')
