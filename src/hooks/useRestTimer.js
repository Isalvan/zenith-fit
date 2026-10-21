import { useEffect, useRef, useState } from 'react';
import { getRecommendedRest, REST_MAX_SECONDS, REST_MIN_TARGET } from '../utils/restTimer';

// routineRest: descansos por tipo de la rutina; getLibraryRest(ejercicio): los de la biblioteca.
export const useRestTimer = (exercises, { enabled, routineRest, getLibraryRest }) => {
  let latest = null;
  for (const exercise of exercises) {
    for (const set of exercise.sets || []) {
      if (typeof set.completedAt === 'number' && Number.isFinite(set.completedAt)
        && (!latest || set.completedAt > latest.set.completedAt)) {
        latest = { exercise, set };
      }
    }
  }

  const completedAt = latest?.set.completedAt ?? null;
  const baseTarget = latest ? getRecommendedRest(latest.exercise, latest.set, {
    routineRest,
    libraryRest: getLibraryRest?.(latest.exercise)
  }) : 120;
  const [now, setNow] = useState(() => Date.now());
  const [adjustment, setAdjustment] = useState(null);
  const [dismissedAt, setDismissedAt] = useState(null);
  const crossing = useRef(null);
  const elapsedSeconds = completedAt === null ? 0 : Math.max(0, Math.floor((now - completedAt) / 1000));
  const targetSeconds = adjustment?.completedAt === completedAt ? adjustment.target : baseTarget;
  const active = enabled && completedAt !== null && dismissedAt !== completedAt && elapsedSeconds < REST_MAX_SECONDS;

  useEffect(() => {
    // Recalcular al restaurar o reactivar, sin dejar intervalos ocultos.
    // eslint-disable-next-line react-hooks/set-state-in-effect -- sincroniza el reloj con el descanso seleccionado
    setNow(Date.now());
    if (!active) return;
    const interval = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(interval);
  }, [completedAt, enabled, active]);

  useEffect(() => {
    if (completedAt === null) {
      crossing.current = null;
      return;
    }
    if (!enabled) return;
    const previous = crossing.current;
    if (previous?.completedAt !== completedAt) {
      // Un descanso restaurado que ya superó el objetivo no vibra.
      const initialElapsed = Math.max(0, Math.floor((Date.now() - completedAt) / 1000));
      crossing.current = { completedAt, elapsedSeconds: initialElapsed, notified: initialElapsed >= targetSeconds };
      return;
    }
    if (active && !previous.notified && previous.elapsedSeconds < targetSeconds && elapsedSeconds >= targetSeconds) {
      previous.notified = true;
      try { navigator.vibrate?.([200, 100, 200]); } catch { /* Dispositivo sin vibración disponible. */ }
    }
    previous.elapsedSeconds = elapsedSeconds;
  }, [completedAt, elapsedSeconds, targetSeconds, enabled, active]);

  const adjust = (delta) => {
    if (completedAt === null) return;
    setAdjustment(previous => ({
      completedAt,
      target: Math.max(REST_MIN_TARGET, (previous?.completedAt === completedAt ? previous.target : baseTarget) + delta)
    }));
  };

  return { active, completedAt, elapsedSeconds, targetSeconds, exerciseName: latest?.exercise.name, adjust, dismiss: () => setDismissedAt(completedAt) };
};

export default useRestTimer;
