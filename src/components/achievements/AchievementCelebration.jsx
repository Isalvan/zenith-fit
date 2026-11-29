import React, { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ACHIEVEMENTS_BY_ID } from '../../utils/achievements/catalog';
import { subscribeCelebrations } from '../../utils/achievements/celebrations';
import { levelLabel, levelMeta, levelStyle } from './achievementUi';
import AchievementIcon from './AchievementIcon';

const AUTO_CLOSE_MS = 7000;
const SPARKS = Array.from({ length: 10 }, (_, i) => ({ angle: (i / 10) * Math.PI * 2, distance: 90 + (i % 3) * 18 }));

// Tarjeta animada que celebra cada nivel nuevo; los niveles se enseñan de uno en uno
const AchievementCelebration = () => {
  const [queue, setQueue] = useState([]);

  useEffect(() => {
    const unsubscribe = subscribeCelebrations((items) => setQueue((current) => [...current, ...items]));
    return () => { unsubscribe(); };
  }, []);

  const current = queue[0];
  const dismiss = useCallback(() => setQueue((items) => items.slice(1)), []);

  useEffect(() => {
    if (!current) return undefined;
    const timer = window.setTimeout(dismiss, AUTO_CLOSE_MS);
    return () => window.clearTimeout(timer);
  }, [current, dismiss]);

  const definition = current ? ACHIEVEMENTS_BY_ID[current.id] : null;

  return (
    <AnimatePresence>
      {current && definition && (() => {
        const meta = levelMeta(current.level);
        const style = levelStyle(current.level);
        return (
          <motion.div
            key={`${current.id}-${current.level}`}
            className="fixed inset-0 z-[90] flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={dismiss}
          >
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-label={`Logro desbloqueado: ${definition.name}, nivel ${meta?.roman}`}
              className={`relative w-full max-w-sm rounded-3xl border bg-surface p-8 text-center overflow-hidden ${style.border}`}
              initial={{ scale: 0.7, y: 40, opacity: 0 }}
              animate={{ scale: 1, y: 0, opacity: 1 }}
              exit={{ scale: 0.9, y: 20, opacity: 0 }}
              transition={{ type: 'spring', stiffness: 260, damping: 20 }}
              onClick={(event) => event.stopPropagation()}
            >
              <div className="absolute inset-0 pointer-events-none" style={{ background: `radial-gradient(circle at 50% 30%, ${style.hex}33, transparent 65%)` }} />

              <div className="relative mx-auto w-28 h-28 mb-6 flex items-center justify-center">
                {SPARKS.map((spark, index) => (
                  <motion.span
                    key={index}
                    aria-hidden="true"
                    className="absolute w-1.5 h-1.5 rounded-full"
                    style={{ backgroundColor: style.hex }}
                    initial={{ x: 0, y: 0, opacity: 0, scale: 0.5 }}
                    animate={{ x: Math.cos(spark.angle) * spark.distance, y: Math.sin(spark.angle) * spark.distance, opacity: [0, 1, 0], scale: [0.5, 1.2, 0.4] }}
                    transition={{ duration: 1.4, delay: 0.25, ease: 'easeOut' }}
                  />
                ))}
                <motion.div
                  aria-hidden="true"
                  className="absolute inset-0 rounded-full border-2 border-dashed"
                  style={{ borderColor: `${style.hex}80` }}
                  animate={{ rotate: 360 }}
                  transition={{ duration: 12, repeat: Infinity, ease: 'linear' }}
                />
                <motion.div
                  className={`relative w-20 h-20 rounded-2xl border flex items-center justify-center ${style.bg} ${style.border} ${style.text}`}
                  style={{ boxShadow: `0 0 40px ${style.hex}55` }}
                  initial={{ rotate: -25, scale: 0.4 }}
                  animate={{ rotate: 0, scale: 1 }}
                  transition={{ type: 'spring', stiffness: 220, damping: 12, delay: 0.1 }}
                >
                  <AchievementIcon name={definition.icon} size={36} />
                </motion.div>
              </div>

              <p className="relative text-xs font-semibold text-ink-3">
                {current.previousLevel > 0 ? '¡Nuevo nivel!' : '¡Logro desbloqueado!'}
              </p>
              <h2 className="relative mt-2 text-2xl font-display font-bold text-white">{definition.name}</h2>
              <p className={`relative mt-2 font-display font-semibold ${style.text}`}>
                Nivel {meta?.roman} · {meta?.name}
              </p>
              <p className="relative mt-1 text-xs text-ink-2">{levelLabel(definition.id, current.level)}</p>

              <div className="relative mt-6 flex items-center justify-between gap-3">
                <span className="text-xs text-ink-3">{queue.length > 1 ? `${queue.length - 1} más` : ''}</span>
                <button
                  type="button"
                  onClick={dismiss}
                  className="px-5 py-2.5 rounded-xl bg-accent text-black text-sm font-semibold hover:bg-accent/90 transition-colors"
                >
                  {queue.length > 1 ? 'Siguiente' : 'Genial'}
                </button>
              </div>
            </motion.div>
          </motion.div>
        );
      })()}
    </AnimatePresence>
  );
};

export default AchievementCelebration;
