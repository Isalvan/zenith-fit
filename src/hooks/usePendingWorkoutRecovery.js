import { useEffect, useRef } from 'react';
import { useToast } from '../components/ui/Toast';
import { PENDING_PREFIX, recoverPendingWorkouts } from '../utils/workoutPersistence';

export function usePendingWorkoutRecovery(user) {
  const toast = useToast();
  const recoveredUser = useRef(null);
  const userId = user?.uid;

  useEffect(() => {
    if (!userId) {
      recoveredUser.current = null;
      return;
    }
    const notify = ({ restored, dropped }) => {
      if (restored) toast('Un entreno no llegó a sincronizarse. Lo hemos recuperado como borrador.', 'warning');
      if (dropped) toast('No se pudo sincronizar una sesión.', 'error');
    };
    const onFailed = ({ detail: { id, kind } }) => {
      const draft = localStorage.getItem('zenith_workout_draft');
      let restored = false;
      try {
        restored = kind === 'strength' && draft && JSON.parse(draft).workoutId === id
          && !localStorage.getItem(PENDING_PREFIX + id);
      } catch {
        // Un borrador ilegible no cuenta como recuperado.
      }
      notify({ restored, dropped: !restored });
    };
    window.addEventListener('zenith:workout-sync-failed', onFailed);
    if (recoveredUser.current !== userId) {
      recoveredUser.current = userId;
      recoverPendingWorkouts({ userId }).then(notify).catch(error => console.error(error));
    }
    return () => window.removeEventListener('zenith:workout-sync-failed', onFailed);
  }, [userId, toast]);
}
