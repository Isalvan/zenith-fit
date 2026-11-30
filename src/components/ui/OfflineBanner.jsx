import { useState, useEffect, useRef } from 'react';
import { useWorkouts } from '../../context/WorkoutsContext';
import { getPendingWorkoutIds, PERSISTENCE_EVENT, UNSYNCABLE_PREFIX, retryArchivedWorkouts, synchronizeWorkouts } from '../../utils/workoutPersistence';
import { useToast } from './Toast';

export function OfflineBanner({ userId }) {
  const { hasPendingWrites, pendingWorkoutIds = [], syncReady } = useWorkouts();
  const toast = useToast();
  const [isOffline, setIsOffline] = useState(!navigator.onLine);
  const [localIds, setLocalIds] = useState(() => getPendingWorkoutIds(userId));
  const [unsyncable, setUnsyncable] = useState(() => getPendingWorkoutIds(userId, localStorage, UNSYNCABLE_PREFIX).length);
  const [showRestored, setShowRestored] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const wasOffline = useRef(!navigator.onLine);
  const timer = useRef(null);
  const pendingCount = new Set([...localIds, ...pendingWorkoutIds]).size;

  useEffect(() => {
    const refresh = () => {
      setLocalIds(getPendingWorkoutIds(userId));
      setUnsyncable(getPendingWorkoutIds(userId, localStorage, UNSYNCABLE_PREFIX).length);
    };
    const onOffline = () => {
      wasOffline.current = true;
      setIsOffline(true);
      setShowRestored(false);
      clearTimeout(timer.current);
    };
    const onOnline = () => { setIsOffline(false); refresh(); };
     
    refresh();
    window.addEventListener('offline', onOffline);
    window.addEventListener('online', onOnline);
    window.addEventListener('storage', refresh);
    window.addEventListener(PERSISTENCE_EVENT, refresh);
    return () => {
      clearTimeout(timer.current);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('storage', refresh);
      window.removeEventListener(PERSISTENCE_EVENT, refresh);
    };
  }, [userId]);

  useEffect(() => {
    if (isOffline || pendingCount || hasPendingWrites || unsyncable || !syncReady) {
       
      setShowRestored(false);
      return;
    }
    if (!wasOffline.current) return;
    wasOffline.current = false;
     
    setShowRestored(true);
    timer.current = setTimeout(() => setShowRestored(false), 4000);
    return () => clearTimeout(timer.current);
  }, [isOffline, pendingCount, hasPendingWrites, unsyncable, syncReady]);

  const sync = async () => {
    setSyncing(true);
    try {
      const result = unsyncable ? await retryArchivedWorkouts(userId) : await synchronizeWorkouts(userId);
      if (result.unsyncable) toast(`${result.unsyncable} entrenos no sincronizables. Conservamos una copia en este dispositivo.`, 'error');
      else if (unsyncable && !result.pending && (result.confirmed || result.retried)) toast('Copia local sincronizada.', 'success');
    } catch {
      toast('No se pudo completar la sincronización. Conservamos las copias pendientes.', 'warning');
    } finally {
      setLocalIds(getPendingWorkoutIds(userId));
      setSyncing(false);
    }
  };

  if (!isOffline && !pendingCount && !hasPendingWrites && !unsyncable && !showRestored) return null;
  return (
    <div role="status" className="sticky top-0 z-[9998] flex flex-wrap items-center justify-center gap-2 bg-zinc-900 px-4 py-2 text-xs text-white shadow-md">
      {isOffline ? <span>Sin conexión · Datos guardados en este dispositivo</span>
        : showRestored && !pendingCount && !hasPendingWrites && !unsyncable ? <span>Conexión restablecida · Datos sincronizados con la nube</span>
          : <span>{unsyncable ? `${unsyncable} entrenos no sincronizables · Copias conservadas en este dispositivo` : 'Conexión disponible · Sincronización pendiente'}</span>}
      {(pendingCount > 0 || hasPendingWrites) &&
        <span>{pendingCount || 1} {pendingCount > 1 ? 'entrenos pendientes' : 'entreno pendiente'}</span>}
      {(pendingCount > 0 || hasPendingWrites || unsyncable > 0) &&
        <button type="button" className="underline disabled:opacity-50" disabled={isOffline || syncing} onClick={sync}>
          {syncing ? 'Sincronizando…' : unsyncable ? 'Reintentar subida' : 'Sincronizar ahora'}
        </button>}
    </div>
  );
}
