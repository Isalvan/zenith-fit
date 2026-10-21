import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence, MotionConfig, useReducedMotion } from 'framer-motion';
import {
    X, Dumbbell, Clock, CalendarCheck, Car, Bus, Plane, PawPrint, Fish, Cat, Star, Trophy,
    Flame, PiggyBank, ShieldCheck, ArrowUpRight, ArrowDownRight, Minus, Sparkles, RotateCcw
} from 'lucide-react';
import { useWorkouts } from '../../context/WorkoutsContext';
import { usePenaltyStatus } from '../../hooks/usePenaltyStatus';
import { useStreakProtections } from '../../hooks/useStreakProtections';
import { useDashboardMetrics } from '../../hooks/useDashboardMetrics';
import { buildMonthlyWrapped } from '../../utils/monthlyWrapped';
import { toSentenceCase } from '../../utils/formatText';
import { CountUp } from '../ui/CountUp';

const SLIDE_MS = 6500;
const COMPARISON_ICONS = { car: Car, bus: Bus, plane: Plane, paw: PawPrint, whale: Fish, cat: Cat };
const MAX_ICONS = 12;

const euros = (value) => new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR' }).format(value || 0);
const decimal = (value, digits = 1) => new Intl.NumberFormat('es-ES', { maximumFractionDigits: digits }).format(value || 0);
const capitalize = (text = '') => text.charAt(0).toUpperCase() + text.slice(1);
const shortDate = (dateId) => dateId ? `${Number(dateId.slice(8, 10))}/${Number(dateId.slice(5, 7))}` : '';

// Colores de los destellos de fondo de cada diapositiva
const GLOWS = {
    sessions: ['#00EEFF', '#0088FF'],
    tonnage: ['#0088FF', '#00EEFF'],
    star: ['#FACC15', '#00EEFF'],
    prs: ['#00EEFF', '#A855F7'],
    streak: ['#FB923C', '#F43F5E'],
    money: ['#22C55E', '#00EEFF'],
    compare: ['#A855F7', '#0088FF'],
    outro: ['#00EEFF', '#FB923C'],
    empty: ['#0088FF', '#00EEFF']
};

/* ─── Barra de progreso de la diapositiva activa ───────────────────────── */
// Se pinta directamente en el DOM para no re-renderizar la diapositiva 60 veces por segundo.
const ActiveProgress = ({ paused, autoplay, onDone }) => {
    const fillRef = useRef(null);
    const elapsedRef = useRef(0);
    const doneRef = useRef(onDone);
    useEffect(() => { doneRef.current = onDone; });

    useEffect(() => {
        if (!autoplay || paused) return undefined;
        let frame;
        let last = performance.now();
        const tick = (now) => {
            elapsedRef.current += now - last;
            last = now;
            const progress = Math.min(elapsedRef.current / SLIDE_MS, 1);
            if (fillRef.current) fillRef.current.style.width = `${progress * 100}%`;
            if (progress >= 1) {
                doneRef.current?.();
                return;
            }
            frame = requestAnimationFrame(tick);
        };
        frame = requestAnimationFrame(tick);
        return () => cancelAnimationFrame(frame);
    }, [paused, autoplay]);

    return <div ref={fillRef} className="h-full rounded-full bg-white" style={{ width: autoplay ? '0%' : '100%' }} />;
};

/* ─── Piezas comunes ───────────────────────────────────────────────────── */
const ITEM_VARIANTS = { hidden: { opacity: 0, y: 24 }, show: { opacity: 1, y: 0 } };
const TAGS = { div: motion.div, h2: motion.h2, p: motion.p };

// Elemento que entra escalonado con el resto de la diapositiva
const Item = ({ children, className = '', as = 'div' }) => {
    const Tag = TAGS[as] || motion.div;
    return <Tag className={className} variants={ITEM_VARIANTS}>{children}</Tag>;
};

const Eyebrow = ({ children, color = 'text-accent' }) => (
    <Item as="p" className={`text-xs font-semibold tracking-[0.2em] uppercase ${color}`}>{children}</Item>
);

const BigNumber = ({ children, className = '' }) => (
    <Item className={`num font-display font-bold leading-none tracking-tight text-brand ${className}`}>{children}</Item>
);

const Glows = ({ colors, reduced }) => (
    <div className="absolute inset-0 overflow-hidden pointer-events-none" aria-hidden="true">
        {colors.map((color, i) => (
            <motion.div
                key={`${color}-${i}`}
                className="absolute w-[70vw] max-w-[420px] aspect-square rounded-full blur-3xl"
                style={{ background: color, opacity: 0.22, left: i === 0 ? '-20%' : '45%', top: i === 0 ? '-10%' : '55%' }}
                animate={reduced ? undefined : { x: [0, i === 0 ? 40 : -50, 0], y: [0, i === 0 ? 30 : -40, 0], scale: [1, 1.15, 1] }}
                transition={reduced ? undefined : { duration: 9 + i * 3, repeat: Infinity, ease: 'easeInOut' }}
            />
        ))}
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_120%,rgba(0,238,255,0.08),transparent_60%)]" />
    </div>
);

const Delta = ({ value }) => {
    if (value == null) return <span className="text-xs text-ink-3">—</span>;
    const Icon = value > 0 ? ArrowUpRight : value < 0 ? ArrowDownRight : Minus;
    const tone = value > 0 ? 'text-accent bg-accent/10' : value < 0 ? 'text-streak bg-streak/10' : 'text-ink-2 bg-white/5';
    return (
        <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold num ${tone}`}>
            <Icon size={14} />{value > 0 ? '+' : ''}{value}%
        </span>
    );
};

/* ─── Diapositivas ─────────────────────────────────────────────────────── */
function buildSlides(data) {
    if (!data || data.isEmpty) {
        return [{
            id: 'empty', glow: GLOWS.empty, render: () => (
                <>
                    <Eyebrow>Tu {data?.monthName || 'mes'} en Zenith</Eyebrow>
                    <Item as="h2" className="text-4xl font-display font-bold mt-4">Un mes en blanco</Item>
                    <Item className="text-lg text-ink-2 mt-3">No hay entrenos registrados en {data?.monthName || 'este mes'}. El siguiente puede ser el bueno.</Item>
                </>
            )
        }];
    }

    const { sessions, tonnage, star, prs, streak, money, comparison } = data;
    const ComparisonIcon = COMPARISON_ICONS[tonnage.comparison?.icon] || Dumbbell;
    const iconCount = Math.min(tonnage.comparison?.count || 0, MAX_ICONS);

    return [
        {
            id: 'sessions', glow: GLOWS.sessions, render: () => (
                <>
                    <Eyebrow>Tu {data.monthName} en Zenith</Eyebrow>
                    <BigNumber className="text-[7rem] sm:text-[8rem] mt-6"><CountUp value={sessions.total} duration={1200} /></BigNumber>
                    <Item className="text-2xl font-display font-semibold mt-2">{sessions.total === 1 ? 'sesión' : 'sesiones'}</Item>
                    <Item className="grid grid-cols-2 gap-3 mt-10">
                        <div className="rounded-2xl bg-white/5 border border-white/10 p-4">
                            <Clock size={18} className="text-accent" />
                            <p className="num text-3xl font-bold mt-2">{decimal(sessions.hours)} h</p>
                            <p className="text-sm text-ink-2">entrenando</p>
                        </div>
                        <div className="rounded-2xl bg-white/5 border border-white/10 p-4">
                            <CalendarCheck size={18} className="text-accent" />
                            <p className="num text-3xl font-bold mt-2"><CountUp value={sessions.activeDays} /></p>
                            <p className="text-sm text-ink-2">{sessions.activeDays === 1 ? 'día activo' : 'días activos'}</p>
                        </div>
                    </Item>
                    {sessions.cardio > 0 && (
                        <Item className="text-sm text-ink-2 mt-4">{sessions.strength} de fuerza · {sessions.cardio} de cardio</Item>
                    )}
                </>
            )
        },
        {
            id: 'tonnage', glow: GLOWS.tonnage, render: () => (
                <>
                    <Eyebrow>Tonelaje</Eyebrow>
                    <Item className="text-lg text-ink-2 mt-4">Has movido</Item>
                    <BigNumber className="text-[5.5rem] sm:text-[6.5rem] mt-1">{decimal(tonnage.tons)}</BigNumber>
                    <Item className="text-2xl font-display font-semibold mt-1">toneladas</Item>
                    {tonnage.comparison && (
                        <>
                            <Item className="text-xl mt-10">
                                Es <span className="text-accent font-semibold">{tonnage.comparison.text}</span>
                            </Item>
                            <Item className="flex flex-wrap gap-2 mt-5">
                                {Array.from({ length: iconCount }, (_, i) => (
                                    <motion.span
                                        key={i}
                                        className="w-11 h-11 rounded-xl bg-accent/10 text-accent flex items-center justify-center"
                                        variants={{ hidden: { opacity: 0, scale: 0.3, rotate: -20 }, show: { opacity: 1, scale: 1, rotate: 0 } }}
                                        transition={{ type: 'spring', stiffness: 400, damping: 18 }}
                                    >
                                        <ComparisonIcon size={22} />
                                    </motion.span>
                                ))}
                                {tonnage.comparison.count > MAX_ICONS && (
                                    <span className="h-11 px-3 rounded-xl bg-white/5 text-sm font-semibold flex items-center num">+{tonnage.comparison.count - MAX_ICONS}</span>
                                )}
                            </Item>
                        </>
                    )}
                </>
            )
        },
        {
            id: 'star', glow: GLOWS.star, render: () => (
                <>
                    <Eyebrow color="text-yellow-300">Ejercicio estrella</Eyebrow>
                    <Item className="mt-8 w-20 h-20 rounded-3xl bg-yellow-300/10 text-yellow-300 flex items-center justify-center">
                        <Star size={40} fill="currentColor" />
                    </Item>
                    {star ? (
                        <>
                            <Item as="h2" className="text-5xl sm:text-6xl font-display font-bold tracking-tight mt-6 break-words text-brand">{toSentenceCase(star.name)}</Item>
                            <Item className="flex flex-wrap gap-2 mt-6">
                                <span className="px-3 py-1.5 rounded-full bg-white/5 border border-white/10 text-sm num">{star.sets} series</span>
                                <span className="px-3 py-1.5 rounded-full bg-white/5 border border-white/10 text-sm num">{star.sessions} {star.sessions === 1 ? 'sesión' : 'sesiones'}</span>
                                <span className="px-3 py-1.5 rounded-full bg-white/5 border border-white/10 text-sm num">{decimal(star.volume / 1000)} t</span>
                            </Item>
                            <Item className="text-lg text-ink-2 mt-6">El que más kilos te ha dado este mes.</Item>
                        </>
                    ) : (
                        <Item className="text-2xl font-display font-semibold mt-6">Este mes tocó cardio y descanso.</Item>
                    )}
                </>
            )
        },
        {
            id: 'prs', glow: GLOWS.prs, render: () => (
                <>
                    <Eyebrow>Récords del mes</Eyebrow>
                    <div className="flex items-end gap-3 mt-6">
                        <BigNumber className="text-[7rem]"><CountUp value={prs.length} duration={900} /></BigNumber>
                        <Item className="text-2xl font-display font-semibold mb-3">{prs.length === 1 ? 'PR' : 'PRs'}</Item>
                    </div>
                    {prs.length > 0 ? (
                        <div className="space-y-2 mt-8">
                            {prs.slice(0, 3).map((pr, i) => (
                                <Item key={`${pr.name}-${i}`} className="flex items-center gap-3 rounded-2xl bg-white/5 border border-white/10 p-3">
                                    <span className="w-10 h-10 rounded-xl bg-accent/10 text-accent flex items-center justify-center shrink-0"><Trophy size={18} /></span>
                                    <div className="min-w-0 flex-1">
                                        <p className="font-semibold truncate">{toSentenceCase(pr.name)}</p>
                                        <p className="text-xs text-ink-2">{shortDate(pr.dateId)} · antes {decimal(pr.previous)} kg</p>
                                    </div>
                                    <div className="text-right">
                                        <p className="num font-bold">{decimal(pr.weight)} kg</p>
                                        <p className="num text-xs text-accent">+{decimal(pr.gain)} kg</p>
                                    </div>
                                </Item>
                            ))}
                            {prs.length > 3 && <Item className="text-sm text-ink-2">y {prs.length - 3} más</Item>}
                        </div>
                    ) : (
                        <Item className="text-lg text-ink-2 mt-6">Sin récords este mes. Los PRs llegan cuando menos te lo esperas: a por {data.nextMonthName}.</Item>
                    )}
                </>
            )
        },
        {
            id: 'streak', glow: GLOWS.streak, render: () => (
                <>
                    <Eyebrow color="text-streak">Constancia</Eyebrow>
                    <Item className="mt-8 w-20 h-20 rounded-3xl bg-streak/15 text-streak flex items-center justify-center">
                        <Flame size={42} className="flame" />
                    </Item>
                    <div className="flex items-end gap-3 mt-6">
                        <Item className="num text-[6.5rem] font-display font-bold leading-none text-streak"><CountUp value={streak.days} duration={1000} /></Item>
                        <Item className="text-2xl font-display font-semibold mb-2">{streak.days === 1 ? 'día' : 'días'} de racha</Item>
                    </div>
                    {streak.weeks.length > 0 && (
                        <>
                            <Item className="flex gap-2 mt-10">
                                {streak.weeks.map((week) => (
                                    <motion.span
                                        key={week.mondayId}
                                        className={`flex-1 h-12 rounded-xl flex items-center justify-center ${week.clean ? 'bg-accent text-black' : 'border border-white/15 text-ink-3'}`}
                                        variants={{ hidden: { opacity: 0, y: 12 }, show: { opacity: 1, y: 0 } }}
                                        title={`Semana del ${shortDate(week.mondayId)}`}
                                    >
                                        {week.clean ? <ShieldCheck size={18} /> : <Minus size={16} />}
                                    </motion.span>
                                ))}
                            </Item>
                            <Item className="text-lg mt-4">
                                <span className="num font-semibold text-accent">{streak.cleanWeeks}</span> de {streak.weeks.length} semanas limpias
                            </Item>
                        </>
                    )}
                </>
            )
        },
        {
            id: 'money', glow: GLOWS.money, render: () => (
                <>
                    <Eyebrow color="text-emerald-400">Dinero</Eyebrow>
                    {money.configured ? (
                        <>
                            <Item className="text-lg text-ink-2 mt-6">{money.lost > 0 ? 'Perdido en multas' : 'Multas este mes'}</Item>
                            <Item className={`num text-6xl sm:text-7xl font-display font-bold mt-1 ${money.lost > 0 ? 'text-streak' : 'text-emerald-400'}`}>
                                {money.lost > 0 ? `−${euros(money.lost)}` : euros(0)}
                            </Item>
                            <Item className="text-sm text-ink-2 mt-2">
                                {money.lost > 0 ? `${money.finedDays} ${money.finedDays === 1 ? 'día multado' : 'días multados'}` : 'Impecable: ni un euro perdido.'}
                                {money.refunded > 0 && ` · ${euros(money.refunded)} devueltos`}
                            </Item>
                            {(money.rewardsTotal != null || money.protectedAmountYear != null) && (
                                <div className="grid grid-cols-1 gap-3 mt-10">
                                    {money.rewardsTotal != null && (
                                        <Item className="flex items-center gap-3 rounded-2xl bg-emerald-400/10 border border-emerald-400/20 p-4">
                                            <PiggyBank size={24} className="text-emerald-400 shrink-0" />
                                            <div>
                                                <p className="num text-2xl font-bold">{euros(money.rewardsTotal)}</p>
                                                <p className="text-sm text-ink-2">te has ahorrado en total</p>
                                            </div>
                                        </Item>
                                    )}
                                    {money.protectedAmountYear != null && (
                                        <Item className="flex items-center gap-3 rounded-2xl bg-white/5 border border-white/10 p-4">
                                            <ShieldCheck size={24} className="text-accent shrink-0" />
                                            <div>
                                                <p className="num text-2xl font-bold">{euros(money.protectedAmountYear)}</p>
                                                <p className="text-sm text-ink-2">protegidos este año</p>
                                            </div>
                                        </Item>
                                    )}
                                </div>
                            )}
                        </>
                    ) : (
                        <>
                            <Item className="mt-8 w-20 h-20 rounded-3xl bg-emerald-400/10 text-emerald-400 flex items-center justify-center"><PiggyBank size={40} /></Item>
                            <Item className="text-3xl font-display font-bold mt-6">Sin multas en juego</Item>
                            <Item className="text-lg text-ink-2 mt-3">Este mes entrenaste porque quisiste. Eso vale más que cualquier euro.</Item>
                        </>
                    )}
                </>
            )
        },
        {
            id: 'compare', glow: GLOWS.compare, render: () => (
                <>
                    <Eyebrow color="text-purple-300">Frente a {comparison.previousMonthName}</Eyebrow>
                    {comparison.hasPrevious ? (
                        <>
                            <Item as="h2" className="text-4xl font-display font-bold mt-6">
                                {(comparison.tonnage.delta ?? 0) >= 0 ? 'Más fuerte que el mes pasado' : 'Un mes para coger aire'}
                            </Item>
                            <div className="space-y-2 mt-8">
                                {[
                                    { label: 'Sesiones', row: comparison.sessions, format: (v) => v },
                                    { label: 'Horas', row: comparison.hours, format: (v) => `${decimal(v)} h` },
                                    { label: 'Tonelaje', row: comparison.tonnage, format: (v) => `${decimal(v / 1000)} t` }
                                ].map(({ label, row, format }) => (
                                    <Item key={label} className="flex items-center gap-3 rounded-2xl bg-white/5 border border-white/10 p-4">
                                        <div className="flex-1">
                                            <p className="text-sm text-ink-2">{label}</p>
                                            <p className="num text-2xl font-bold">{format(row.current)} <span className="text-sm font-normal text-ink-3">vs {format(row.previous)}</span></p>
                                        </div>
                                        <Delta value={row.delta} />
                                    </Item>
                                ))}
                            </div>
                        </>
                    ) : (
                        <>
                            <Item as="h2" className="text-4xl font-display font-bold mt-6">Tu punto de partida</Item>
                            <Item className="text-lg text-ink-2 mt-3">En {comparison.previousMonthName} no hay entrenos con los que comparar. El mes que viene ya tendrás rival: tú.</Item>
                        </>
                    )}
                </>
            )
        },
        {
            id: 'outro', glow: GLOWS.outro, render: ({ onRestart, onClose }) => (
                <>
                    <Item className="w-16 h-16 rounded-2xl bg-accent/10 text-accent flex items-center justify-center"><Sparkles size={30} /></Item>
                    <Item as="h2" className="text-5xl sm:text-6xl font-display font-bold tracking-tight mt-6">
                        Así fue tu <span className="text-brand">{data.monthName}</span>
                    </Item>
                    <Item className="flex flex-wrap gap-2 mt-8">
                        {[
                            `${sessions.total} ${sessions.total === 1 ? 'sesión' : 'sesiones'}`,
                            `${decimal(sessions.hours)} h`,
                            `${decimal(tonnage.tons)} t`,
                            `${prs.length} ${prs.length === 1 ? 'PR' : 'PRs'}`,
                            `${streak.cleanWeeks} semanas limpias`
                        ].map((chip) => (
                            <span key={chip} className="px-3 py-1.5 rounded-full bg-white/5 border border-white/10 text-sm num">{chip}</span>
                        ))}
                    </Item>
                    <Item className="text-xl mt-8">{capitalize(data.nextMonthName)} empieza ahora. <span className="text-accent font-semibold">A por más.</span></Item>
                    <Item className="grid grid-cols-2 gap-2 mt-10">
                        <button
                            id="wrapped-restart"
                            type="button"
                            onClick={(e) => { e.stopPropagation(); onRestart(); }}
                            className="h-12 rounded-xl bg-white/10 hover:bg-white/15 text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer"
                        >
                            <RotateCcw size={16} /> Ver de nuevo
                        </button>
                        <button
                            id="wrapped-done"
                            type="button"
                            onClick={(e) => { e.stopPropagation(); onClose(); }}
                            className="h-12 rounded-xl bg-accent text-black text-sm font-semibold cursor-pointer"
                        >
                            Cerrar
                        </button>
                    </Item>
                </>
            )
        }
    ];
}

/* ─── Visor a pantalla completa ────────────────────────────────────────── */
const WrappedStories = ({ monthId, onClose, now }) => {
    const { workouts } = useWorkouts();
    const penalty = usePenaltyStatus();
    const { protections } = useStreakProtections();
    const { metrics } = useDashboardMetrics(protections);
    const reduced = useReducedMotion();
    const [index, setIndex] = useState(0);
    const [paused, setPaused] = useState(false);
    const pressRef = useRef(0);
    const [referenceNow] = useState(() => now || new Date());

    const data = useMemo(() => buildMonthlyWrapped({
        workouts,
        monthId,
        now: referenceNow,
        protections,
        weeklyTarget: metrics?.targetSessions,
        penaltyStatus: penalty.status,
        penaltyDays: penalty.days
    }), [workouts, monthId, referenceNow, protections, metrics?.targetSessions, penalty.status, penalty.days]);
    const slides = useMemo(() => buildSlides(data), [data]);
    const current = Math.min(index, slides.length - 1);
    const isLast = current === slides.length - 1;

    const next = useCallback(() => setIndex((i) => Math.min(i + 1, slides.length - 1)), [slides.length]);
    const prev = useCallback(() => setIndex((i) => Math.max(i - 1, 0)), []);

    // Teclado, y la página de debajo no se desplaza mientras está abierto
    useEffect(() => {
        const onKey = (event) => {
            if (event.key === 'Escape') onClose();
            else if (event.key === 'ArrowRight' || event.key === ' ') { event.preventDefault(); next(); }
            else if (event.key === 'ArrowLeft') prev();
        };
        window.addEventListener('keydown', onKey);
        const overflow = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
        return () => {
            window.removeEventListener('keydown', onKey);
            document.body.style.overflow = overflow;
        };
    }, [next, prev, onClose]);

    const handleTap = (event) => {
        // Mantener pulsado pausa; un toque corto avanza (o retrocede en el tercio izquierdo)
        if (pressRef.current && Date.now() - pressRef.current > 350) return;
        const rect = event.currentTarget.getBoundingClientRect();
        if (rect.width > 0 && event.clientX - rect.left < rect.width * 0.3) prev();
        else next();
    };

    const slide = slides[current];
    const container = {
        hidden: { opacity: 0 },
        show: { opacity: 1, transition: reduced ? { duration: 0 } : { staggerChildren: 0.12, delayChildren: 0.1 } },
        exit: { opacity: 0, transition: { duration: reduced ? 0 : 0.2 } }
    };

    const content = (
        <MotionConfig reducedMotion="user">
        <div
            className="fixed inset-0 z-[300] bg-[#05060A] text-white flex items-stretch justify-center"
            role="dialog"
            aria-modal="true"
            aria-label={`Tu ${data?.monthName || 'mes'} en Zenith`}
            id="wrapped-stories"
        >
            <div className="relative w-full max-w-md h-full md:h-[calc(100%-3rem)] md:my-6 md:rounded-3xl md:border md:border-white/10 overflow-hidden bg-[#07080D]">
                <AnimatePresence initial={false}>
                    <motion.div
                        key={slide.id}
                        className="absolute inset-0"
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        transition={{ duration: reduced ? 0 : 0.5 }}
                    >
                        <Glows colors={slide.glow} reduced={reduced} />
                    </motion.div>
                </AnimatePresence>

                {/* Barras de progreso y cierre */}
                <div className="absolute top-0 inset-x-0 z-20 px-3 pt-[max(env(safe-area-inset-top),12px)]">
                    <div className="flex gap-1" aria-hidden="true">
                        {slides.map((s, i) => (
                            <div key={s.id} className="wrapped-progress flex-1 h-[3px] rounded-full bg-white/20 overflow-hidden">
                                {i < current && <div className="h-full w-full bg-white rounded-full" />}
                                {i === current && (
                                    <ActiveProgress key={`active-${i}`} paused={paused} autoplay={!reduced && !isLast} onDone={next} />
                                )}
                            </div>
                        ))}
                    </div>
                    <div className="flex items-center justify-between mt-3">
                        <p className="text-xs font-semibold text-white/70">
                            <span className="text-accent">ZENITH</span> · {data?.label}
                        </p>
                        <button
                            id="wrapped-close"
                            type="button"
                            onClick={(e) => { e.stopPropagation(); onClose(); }}
                            aria-label="Cerrar resumen"
                            autoFocus
                            className="w-10 h-10 -mr-2 rounded-full flex items-center justify-center text-white/80 hover:bg-white/10 cursor-pointer"
                        >
                            <X size={22} />
                        </button>
                    </div>
                </div>

                {/* Zona de toque */}
                <div
                    className="absolute inset-0 z-10 select-none"
                    onPointerDown={() => { pressRef.current = Date.now(); setPaused(true); }}
                    onPointerUp={() => setPaused(false)}
                    onPointerLeave={() => setPaused(false)}
                    onPointerCancel={() => setPaused(false)}
                    onClick={handleTap}
                >
                    <AnimatePresence mode="wait">
                        <motion.div
                            key={slide.id}
                            className="wrapped-slide h-full flex flex-col px-6 pt-20 pb-10 overflow-y-auto"
                            data-slide={slide.id}
                            variants={container}
                            initial="hidden"
                            animate="show"
                            exit="exit"
                        >
                            {/* my-auto centra sin recortar por arriba cuando el contenido no cabe */}
                            <div className="my-auto">
                                {slide.render({ onRestart: () => setIndex(0), onClose })}
                            </div>
                        </motion.div>
                    </AnimatePresence>
                </div>
                <p className="sr-only" aria-live="polite">Diapositiva {current + 1} de {slides.length}</p>
            </div>
        </div>
        </MotionConfig>
    );

    return typeof document !== 'undefined' ? createPortal(content, document.body) : content;
};

export default WrappedStories;
