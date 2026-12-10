import { useEffect } from 'react';
import { useToast } from '../components/ui/Toast';
import { recoverPendingWorkouts } from '../utils/workoutPersistence';
import { workoutConflictMessage } from '../utils/workoutMerge3';
import { OUTBOX_FAILED_EVENT } from '../data/offline/outbox';

export function usePendingWorkoutRecovery(user) {
  const toast = useToast();
  const userId = user?.uid;
  useEffect(() => {
    if (!userId) return;
    let active = true;
    const recover = () => {
      if (!navigator.onLine) return;
      recoverPendingWorkouts({ userId }).then(({ unsyncable }) => {
        if (active && unsyncable) toast(`${unsyncable} entrenos no sincronizables. Conservamos una copia en este dispositivo.`, 'error');
      }).catch(error => console.error(error));
    };
    const onFailed = ({ detail }) => {
      if (detail.userId !== userId) return;
      toast(detail.unsyncable
        ? '1 entreno no sincronizable. Conservamos una copia en este dispositivo.'
        : 'Un entreno sigue pendiente. Conservamos la copia y volveremos a intentarlo.', 'warning');
    };
    const onMerge = ({ detail }) => {
      if (detail.userId === userId) toast(workoutConflictMessage(detail.conflicts), 'warning');
    };
    const onOutboxFailed = ({ detail }) => {
      if (detail.uid !== userId) return;
      toast(detail.message ? `No se pudo guardar un cambio: ${detail.message}` : 'No se pudo guardar un cambio hecho sin conexión.', 'error');
    };
    recover();
    const timer = window.setInterval(recover, 60000);
    window.addEventListener(OUTBOX_FAILED_EVENT, onOutboxFailed);
    window.addEventListener('online', recover);
    window.addEventListener('zenith:workout-sync-failed', onFailed);
    window.addEventListener('zenith:workout-merge', onMerge);
    return () => {
      active = false;
      clearInterval(timer);
      window.removeEventListener('online', recover);
      window.removeEventListener(OUTBOX_FAILED_EVENT, onOutboxFailed);
      window.removeEventListener('zenith:workout-sync-failed', onFailed);
      window.removeEventListener('zenith:workout-merge', onMerge);
    };
  }, [userId, toast]);
}
