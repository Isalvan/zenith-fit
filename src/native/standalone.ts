import { registerPlugin } from '@capacitor/core'

const InstalledApps = registerPlugin<{ isInstalled(o: { packageName: string }): Promise<{ installed: boolean }> }>('InstalledApps')

/**
 * Dentro de Aether: ¿está también la app suelta de Zenith? Entonces la salud la lleva solo ella
 * (HUB-APP-MOVIL-4). Si no se puede saber se da por instalada: mejor de menos que dos veces.
 */
export async function standaloneInstalled() {
  try {
    return (await InstalledApps.isInstalled({ packageName: 'com.isalvan.zenithfit' })).installed
  } catch {
    return true
  }
}
