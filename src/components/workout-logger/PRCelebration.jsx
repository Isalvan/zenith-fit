import React, { useEffect } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { Crown } from 'lucide-react';

/* Celebración de récord: destello dorado de 1-2 s. Se cierra sola o con un toque y nunca bloquea el registro. */
export const PRCelebration = ({ message, onDone }) => {
  const reduce = useReducedMotion();

  useEffect(() => {
    if (!message) return undefined;
    try {
      navigator.vibrate?.([80, 40, 120]);
    } catch {
      /* sin vibración */
    }
    const t = window.setTimeout(onDone, 1800);
    return () => window.clearTimeout(t);
  }, [message, onDone]);

  return (
    <AnimatePresence>
      {message && (
        <motion.div
          id="pr-celebration"
          role="status"
          aria-live="polite"
          onClick={onDone}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: reduce ? 0.1 : 0.25 }}
          className="fixed inset-0 z-[400] flex items-center justify-center p-6 cursor-pointer"
          style={{ background: 'radial-gradient(circle at center, rgba(251,191,36,0.45), rgba(0,0,0,0.75) 70%)' }}
        >
          <motion.div
            initial={reduce ? false : { scale: 0.6, opacity: 0 }}
            animate={reduce ? { opacity: 1 } : { scale: [0.6, 1.12, 1], opacity: 1 }}
            transition={{ duration: reduce ? 0 : 0.5 }}
            className="flex flex-col items-center gap-3 text-center"
          >
            <Crown size={56} className="text-amber-300" />
            <p className="text-2xl font-display font-semibold text-amber-200 num">{message}</p>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
