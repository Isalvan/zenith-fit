import React from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { Sparkles, ChevronRight } from 'lucide-react';

const decimal = (value) => new Intl.NumberFormat('es-ES', { maximumFractionDigits: 1 }).format(value || 0);

/* Tarjeta del dashboard que abre el Wrapped del mes anterior (días 1 a 7). */
const WrappedCard = ({ monthName, sessions = 0, hours = 0, onOpen, className = '', style }) => {
    const reduced = useReducedMotion();
    return (
        <button
            id="wrapped-card"
            type="button"
            onClick={onOpen}
            style={style}
            className={`card-hero relative w-full overflow-hidden rounded-2xl p-4 md:p-5 text-left cursor-pointer flex items-center gap-4 ${className}`}
        >
            <span className="absolute inset-0 pointer-events-none" aria-hidden="true">
                <motion.span
                    className="absolute -top-10 -left-6 w-40 h-40 rounded-full blur-3xl bg-accent/25"
                    animate={reduced ? undefined : { x: [0, 30, 0], y: [0, 10, 0] }}
                    transition={reduced ? undefined : { duration: 8, repeat: Infinity, ease: 'easeInOut' }}
                />
                <motion.span
                    className="absolute -bottom-12 right-0 w-44 h-44 rounded-full blur-3xl bg-[#0088FF]/25"
                    animate={reduced ? undefined : { x: [0, -25, 0], y: [0, -12, 0] }}
                    transition={reduced ? undefined : { duration: 10, repeat: Infinity, ease: 'easeInOut' }}
                />
            </span>
            <span className="relative w-12 h-12 rounded-2xl bg-accent/15 text-accent flex items-center justify-center shrink-0">
                <Sparkles size={22} />
            </span>
            <span className="relative flex-1 min-w-0">
                <span className="block text-xs font-semibold tracking-[0.18em] uppercase text-accent">Resumen mensual</span>
                <span className="block text-lg md:text-xl font-display font-bold mt-0.5">Tu <span className="text-brand">{monthName}</span> en Zenith</span>
                <span className="block text-sm text-ink-2 mt-0.5">
                    {sessions} {sessions === 1 ? 'sesión' : 'sesiones'} · {decimal(hours)} h · Tócalo para verlo
                </span>
            </span>
            <ChevronRight size={20} className="relative text-ink-2 shrink-0" />
        </button>
    );
};

export default WrappedCard;
