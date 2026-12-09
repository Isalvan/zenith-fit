import { useEffect } from 'react';
import { isNativeApp } from '../native/platform';

/** Avisa a la pantalla de Salud de que hay datos nuevos (o de que la sincronización falló). */
export const HEALTH_SYNC_EVENT = 'zenith:health-sync';

const MIN_GAP_MS = 15 * 60 * 1000;

/**
 * En la app Android, trae los datos de Health Connect al abrir la app y al volver a ella
 * (como mucho cada 15 minutos). En la web no hace nada: Health Connect solo existe en el móvil.
 */
export function useHealthSync(user) {
    useEffect(() => {
        if (!user || !isNativeApp()) return undefined;
        let lastRun = 0;
        let removeListener = null;
        let cancelled = false;

        const run = async (force = false) => {
            if (!force && Date.now() - lastRun < MIN_GAP_MS) return;
            lastRun = Date.now();
            try {
                const { syncHealth } = await import('../native/healthConnect');
                const result = await syncHealth(user.uid);
                window.dispatchEvent(new CustomEvent(HEALTH_SYNC_EVENT, { detail: result }));
            } catch (error) {
                console.error('Health Connect:', error);
                window.dispatchEvent(new CustomEvent(HEALTH_SYNC_EVENT, { detail: { state: 'error', error: error?.message } }));
            }
        };

        void run(true);
        import('@capacitor/app').then(({ App }) => {
            if (cancelled) return;
            App.addListener('resume', () => { void run(); }).then((handle) => {
                if (cancelled) handle.remove(); else removeListener = () => handle.remove();
            });
        });
        return () => {
            cancelled = true;
            removeListener?.();
        };
    }, [user]);
}
