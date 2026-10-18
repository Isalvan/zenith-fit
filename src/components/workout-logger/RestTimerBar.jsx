import React from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { X } from 'lucide-react';
import { toSentenceCase } from '../../utils/formatText';
import { formatRest as formatRestTime } from '../../utils/restTimer';

// Deriva el estado visual según el contrato compartido
const getTimerState = (elapsed, target) => {
  if (elapsed < target) return 'resting';
  if (elapsed < 1.5 * target) return 'ready';
  return 'over';
};

const STATE_STYLES = {
  resting: {
    elapsedText: 'text-white',
    progressBar: 'bg-ink-2'
  },
  ready: {
    elapsedText: 'text-accent',
    progressBar: 'bg-accent'
  },
  over: {
    elapsedText: 'text-streak',
    progressBar: 'bg-streak'
  }
};

export const RestTimerBar = ({
  elapsedSeconds = 0,
  targetSeconds = 60,
  exerciseName,
  onAdjust,
  onDismiss,
  className = ''
}) => {
  const shouldReduceMotion = useReducedMotion();
  const safeElapsed = Math.max(0, Math.floor(Number(elapsedSeconds) || 0));
  const safeTarget = Math.max(1, Math.floor(Number(targetSeconds) || 1));

  const state = getTimerState(safeElapsed, safeTarget);
  const styles = STATE_STYLES[state];
  const progressRatio = Math.min(Math.max(safeElapsed / safeTarget, 0), 1);
  const excessSeconds = Math.max(0, safeElapsed - safeTarget);
  const formattedExercise = exerciseName ? toSentenceCase(exerciseName) : '';

  return (
    <div
      data-testid="rest-timer-bar"
      data-state={state}
      className={`relative overflow-hidden w-full min-h-[56px] rounded-2xl bg-surface/95 backdrop-blur-md border border-line shadow-lg select-none ${className}`.trim()}
    >
      <div className="flex items-center justify-between gap-2 px-3 py-1.5 min-h-[56px]">
        {/* Etiqueta y nombre del ejercicio */}
        <div className="flex-1 min-w-0 text-left">
          <p className="text-xs font-medium text-ink-2 leading-tight">Descanso</p>
          {formattedExercise && (
            <p className="text-xs text-ink-3 truncate leading-tight mt-0.5" title={formattedExercise}>
              {formattedExercise}
            </p>
          )}
        </div>

        {/* Tiempo transcurrido / objetivo y exceso */}
        <motion.div
          key={state === 'ready' ? 'ready' : 'default'}
          initial={state === 'ready' && !shouldReduceMotion ? { scale: 0.92, opacity: 0.7 } : false}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ duration: shouldReduceMotion ? 0 : 0.22, ease: 'easeOut' }}
          className={`flex items-baseline gap-1.5 shrink-0 ${state === 'ready' && !shouldReduceMotion ? 'pop-in' : ''}`}
        >
          <span
            role="timer"
            aria-live="off"
            className="num text-base sm:text-lg font-semibold leading-none whitespace-nowrap"
          >
            <span className={styles.elapsedText}>{formatRestTime(safeElapsed)}</span>
            <span className="text-ink-2">{` / ${formatRestTime(safeTarget)}`}</span>
          </span>
          {state === 'over' && (
            <span className="num text-xs font-semibold text-streak leading-none whitespace-nowrap">
              +{formatRestTime(excessSeconds)}
            </span>
          )}
        </motion.div>

        {/* Controles rápidos: -15s, +15s y cerrar */}
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => onAdjust && onAdjust(-15)}
            aria-label="Restar 15 segundos"
            className="h-10 min-w-10 px-2 rounded-xl bg-surface-2 hover:bg-surface-3 text-xs font-semibold num text-ink-2 hover:text-white flex items-center justify-center cursor-pointer transition-colors"
          >
            −15
          </button>
          <button
            type="button"
            onClick={() => onAdjust && onAdjust(15)}
            aria-label="Sumar 15 segundos"
            className="h-10 min-w-10 px-2 rounded-xl bg-surface-2 hover:bg-surface-3 text-xs font-semibold num text-ink-2 hover:text-white flex items-center justify-center cursor-pointer transition-colors"
          >
            +15
          </button>
          <button
            type="button"
            onClick={() => onDismiss && onDismiss()}
            aria-label="Ocultar descanso"
            className="h-10 w-10 rounded-xl flex items-center justify-center text-ink-2 hover:text-white hover:bg-surface-2 cursor-pointer transition-colors"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Barra inferior de progreso (3px) */}
      <div className="absolute inset-x-0 bottom-0 h-[3px] bg-surface-3 overflow-hidden" aria-hidden="true">
        <div
          className={`h-full ${styles.progressBar} ${shouldReduceMotion ? '' : 'transition-[width] duration-300 ease-out'}`}
          style={{ width: `${progressRatio * 100}%` }}
        />
      </div>
    </div>
  );
};

export default RestTimerBar;
