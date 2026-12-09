import { useEffect, useRef, useState } from 'react';
import { DRAFT_KEY, PERSISTENCE_EVENT } from '../../utils/workoutPersistence';
import { isNativeApp } from '../../native/platform';

export function ServiceWorkerUpdate() {
  const [available, setAvailable] = useState(false);
  const [hasDraft, setHasDraft] = useState(() => !!localStorage.getItem(DRAFT_KEY));
  const update = useRef(null);

  useEffect(() => {
    let active = true;
    // El plugin deja de inyectar el registro automático al encontrar este módulo.
    // La app Android lleva los archivos dentro del APK y se actualiza con builds nuevas:
    // el service worker solo serviría una versión antigua guardada.
    if (import.meta.env.PROD && !isNativeApp()) import('virtual:pwa-register').then(({ registerSW }) => {
      if (!active) return;
      update.current = registerSW({ onNeedRefresh: () => setAvailable(true) });
    }).catch(error => console.error(error));
    const refresh = () => setHasDraft(!!localStorage.getItem(DRAFT_KEY));
    window.addEventListener(PERSISTENCE_EVENT, refresh);
    window.addEventListener('storage', refresh);
    return () => {
      active = false;
      window.removeEventListener(PERSISTENCE_EVENT, refresh);
      window.removeEventListener('storage', refresh);
    };
  }, []);

  if (!available) return null;
  return (
    <div role="status" className="fixed bottom-24 right-4 z-[9997] max-w-xs rounded-xl bg-zinc-800 p-3 text-xs text-white shadow-lg">
      <span>Nueva versión disponible · </span>
      <button type="button" className="underline disabled:opacity-50" disabled={hasDraft} onClick={() => {
        // Se vuelve a consultar para cubrir un borrador creado justo antes del clic.
        if (!localStorage.getItem(DRAFT_KEY)) void update.current?.(true);
        else setHasDraft(true);
      }}>Actualizar</button>
      {hasDraft && <p className="mt-1">Podrás actualizar al terminar o descartar el entreno.</p>}
    </div>
  );
}
