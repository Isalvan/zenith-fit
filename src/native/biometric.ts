import { NativeBiometric } from '@capgo/capacitor-native-biometric'
import { isNativeApp } from './platform'

/** Huella o cara del móvil para el bloqueo local (solo en la app Android). */
export async function biometricAvailable() {
  if (!isNativeApp()) return false
  try {
    return (await NativeBiometric.isAvailable()).isAvailable
  } catch {
    return false
  }
}

/** true si el sistema confirma la identidad; false si se cancela o no se reconoce. */
export async function verifyBiometric() {
  try {
    await NativeBiometric.verifyIdentity({
      title: 'Desbloquear Zenith',
      subtitle: 'Usa tu huella o tu cara',
      negativeButtonText: 'Usar PIN',
    })
    return true
  } catch {
    return false
  }
}
