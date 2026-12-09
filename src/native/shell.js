import { App } from '@capacitor/app';

/** Hay una ventana o panel abierto: los modales de Zenith se marcan con aria-modal. */
const overlayOpen = () => document.querySelector('[aria-modal="true"]') !== null;

/**
 * Comportamiento solo de la app: el gesto atrás de Android cierra primero la ventana abierta
 * (con el mismo Escape que el teclado), luego vuelve atrás en el historial y solo al final
 * minimiza la app.
 */
export function startNativeShell() {
    void App.addListener('backButton', ({ canGoBack }) => {
        if (overlayOpen()) {
            (document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
        } else if (canGoBack) {
            window.history.back();
        } else {
            void App.minimizeApp();
        }
    });
}
