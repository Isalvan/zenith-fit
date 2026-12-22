import { App } from '@capacitor/app'

/**
 * Solo en la app: el gesto atrás de Android cierra primero la ventana abierta (el mismo evento
 * `cancel` que la tecla Escape en un <dialog>), luego vuelve atrás en el historial y solo al
 * final minimiza la app.
 */
export function startNativeShell() {
  void App.addListener('backButton', ({ canGoBack }) => {
    const dialogs = document.querySelectorAll<HTMLDialogElement>('dialog[open]')
    const top = dialogs[dialogs.length - 1]
    if (top) top.dispatchEvent(new Event('cancel', { cancelable: true }))
    else if (canGoBack) window.history.back()
    else void App.minimizeApp()
  })
}
