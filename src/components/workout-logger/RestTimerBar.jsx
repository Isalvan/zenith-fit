import React from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { Timer, X } from 'lucide-react';
import { toSentenceCase } from '../../utils/formatText';
import { formatRest as formatRestTime } from '../../utils/restTimer';

// Deriva el estado visual según el contrato compartido
const getTimerState = (elapsed, target) => {
  if (elapsed < target) return 'resting';
  if (elapsed < 1.5 * target) return 'ready';
  return 'over';
};

const STATE_STYLES = {
  resting: { elapsedText: 'text-white', progressBar: 'bg-ink-2' },
  ready: { elapsedText: 'text-accent', progressBar: 'bg-accent' },
  over: { elapsedText: 'text-streak', progressBar: 'bg-streak' }
};

const adjustButton = 'h-11 min-w-11 px-2 rounded-xl bg-surface-2 hover:bg-surface-3 text-sm font-semibold num text-ink-2 hover:text-white flex items-center justify-center cursor-pointer transition-colors';

/* Fila del pie del registro: siempre visible; en reposo hasta completar una serie */
export const RestTimerBar = ({
  idle = false,
  elapsedSeconds = 0,
  targetSeconds = 60,
  exerciseName,
  onAdjust,
  onDismiss,
  className = ''
}) => {
  const shouldReduceMotion = useReducedMotion();

  if (idle) {
    return (
      <div data-testid="rest-timer-bar" data-state="idle" className={`relative flex items-center gap-2 h-12 px-1 select-none ${className}`.trim()}>
        <Timer size={18} className="text-ink-3 shrink-0" aria-hidden="true" />
        <p className="text-sm text-ink-3 truncate">Descanso · empieza al apuntar las reps</p>
      </div>
    );
  }

  const safeElapsed = Math.max(0, Math.floor(Number(elapsedSeconds) || 0));
  const safeTarget = Math.max(1, Math.floor(Number(targetSeconds) || 1));
  const state = getTimerState(safeElapsed, safeTarget);
  const styles = STATE_STYLES[state];
  const progressRatio = Math.min(safeElapsed / safeTarget, 1);
  const excessSeconds = Math.max(0, safeElapsed - safeTarget);
  const formattedExercise = exerciseName ? toSentenceCase(exerciseName) : '';

  return (
    <div data-testid="rest-timer-bar" data-state={state} className={`relative flex items-center gap-2 h-12 px-1 select-none ${className}`.trim()}>
      {/* Progreso: línea en el borde superior del pie */}
      <div className="absolute -top-3 -inset-x-3 h-[3px] bg-surface-3 overflow-hidden md:top-auto md:-bottom-1 md:inset-x-0 md:rounded-full" aria-hidden="true">
        <div
          className={`h-full ${styles.progressBar} ${shouldReduceMotion ? '' : 'transition-[width] duration-300 ease-out'}`}
          style={{ width: `${progressRatio * 100}%` }}
        />
      </div>

      {/* Tiempo y ejercicio */}
      <motion.div
        key={state === 'ready' ? 'ready' : 'default'}
        initial={state === 'ready' && !shouldReduceMotion ? { scale: 0.94, opacity: 0.7 } : false}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ duration: shouldReduceMotion ? 0 : 0.22, ease: 'easeOut' }}
        className="flex-1 min-w-0"
      >
        <div className="flex items-baseline gap-1.5">
          <span role="timer" aria-live="off" className="num text-xl font-semibold leading-none whitespace-nowrap">
            <span className={styles.elapsedText}>{formatRestTime(safeElapsed)}</span>
            <span className="text-base text-ink-3">{` / ${formatRestTime(safeTarget)}`}</span>
          </span>
          {state === 'over' && (
            <span className="num text-xs font-semibold text-streak leading-none whitespace-nowrap">+{formatRestTime(excessSeconds)}</span>
          )}
        </div>
        <p className="text-xs text-ink-3 truncate leading-tight mt-1">
          Descanso{formattedExercise && ` · ${formattedExercise}`}
        </p>
      </motion.div>

      {/* Controles: -15s, +15s y cerrar */}
      <div className="flex items-center gap-1.5 shrink-0">
        <button type="button" onClick={() => onAdjust?.(-15)} aria-label="Restar 15 segundos" className={adjustButton}>−15</button>
        <button type="button" onClick={() => onAdjust?.(15)} aria-label="Sumar 15 segundos" className={adjustButton}>+15</button>
        <button
          type="button"
          onClick={() => onDismiss?.()}
          aria-label="Ocultar descanso"
          className="h-11 w-11 rounded-xl flex items-center justify-center text-ink-3 hover:text-white hover:bg-surface-2 cursor-pointer transition-colors"
        >
          <X size={18} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
};

export default RestTimerBar;
