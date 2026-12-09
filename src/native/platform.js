import { Capacitor } from '@capacitor/core';

/** true dentro de la app Android (Capacitor); false en cualquier navegador o PWA. */
export const isNativeApp = () => Capacitor.isNativePlatform();
