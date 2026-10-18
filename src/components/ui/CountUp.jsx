import React, { useEffect, useRef, useState } from 'react';

const prefersReducedMotion = () =>
  typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/* Número que cuenta desde el valor mostrado hasta el nuevo. */
export const CountUp = ({ value, duration = 700, suffix = '' }) => {
  const target = Number(value) || 0;
  const [display, setDisplay] = useState(prefersReducedMotion() ? target : 0);
  // Valor realmente pintado: si la animación se interrumpe (StrictMode, cambio de
  // valor a mitad), la siguiente arranca desde aquí y nunca se queda congelada.
  const shownRef = useRef(display);

  useEffect(() => {
    const show = (v) => {
      shownRef.current = v;
      setDisplay(v);
    };
    const from = shownRef.current;
    if (prefersReducedMotion() || from === target) {
      show(target);
      return;
    }

    let frame;
    const start = performance.now();
    const tick = (now) => {
      const t = Math.min((now - start) / duration, 1);
      const eased = 1 - Math.pow(1 - t, 3);
      show(Math.round(from + (target - from) * eased));
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target, duration]);

  return <>{prefersReducedMotion() ? target : display}{suffix}</>;
};
