import React, { useState, useEffect, useMemo, lazy, Suspense } from 'react';
import { Flame, Play, Trophy, ChevronRight, Dumbbell, Activity, UploadCloud, ShieldCheck, Check, Clock, ArrowLeftRight, Gauge } from 'lucide-react';
import { collection, doc, getDoc, getDocs, query, where } from 'firebase/firestore';
import { db, auth } from '../firebase';
import { useDashboardMetrics } from '../hooks/useDashboardMetrics';
import { useStreakProtections } from '../hooks/useStreakProtections';
import { getAssignedRoutineIdForDate } from '../utils/routineUtils';
import SingleUseImportModal from './workout-logger/SingleUseImportModal';
import ProtectStreakModal from './streak/ProtectStreakModal';
import { CountUp } from './ui/CountUp';
import PenaltyCard from './penalty/PenaltyCard';
import { useWorkouts } from '../context/WorkoutsContext';
import { findPendingRoutines } from '../utils/pendingRoutine';
import { buildRoutineDurations } from '../utils/routineDuration';
import { getLoadTrend } from '../utils/trainingLoad';
import { buildMonthlyWrapped, getWrappedMonthForToday } from '../utils/monthlyWrapped';
import WrappedCard from './wrapped/WrappedCard';

// Las gráficas quedan bajo el pliegue: Recharts se descarga aparte para no frenar el arranque
const StatsView = lazy(() => import('./StatsView'));
// Las diapositivas del resumen mensual solo se descargan al abrirlas
const WrappedStories = lazy(() => import('./wrapped/WrappedStories'));

const formatToday = () => {
    const text = new Date().toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'short' });
    return text.charAt(0).toUpperCase() + text.slice(1);
};

const routineMeta = (routine) => {
    const exercises = routine?.exercises || [];
    const sets = exercises.reduce((acc, ex) => acc + (ex.sets?.length || 0), 0);
    const parts = [`${exercises.length} ${exercises.length === 1 ? 'ejercicio' : 'ejercicios'}`];
    if (sets > 0) parts.push(`${sets} series`);
    return parts.join(' · ');
};

/* ─── Cabecera ────────────────────────────────────────────────────────── */
const DashboardHeader = ({ userName, streak }) => (
    <header className="reveal flex items-center justify-between gap-4 mb-5 md:mb-8">
        <div className="min-w-0">
            <p className="text-sm text-ink-2">{formatToday()}</p>
            <h1 className="text-2xl md:text-4xl font-display font-bold tracking-tight truncate">Hola, <span className="text-brand">{userName}</span></h1>
        </div>
        {streak > 0 && (
            <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-streak/10 text-streak flex-shrink-0" title="Racha actual">
                <Flame size={16} className="flame" />
                <span className="num text-sm font-semibold"><CountUp value={streak} /></span>
                <span className="text-sm hidden sm:inline">{streak === 1 ? 'día' : 'días'}</span>
            </div>
        )}
    </header>
);

/* ─── Entreno de hoy ──────────────────────────────────────────────────── */
const SecondaryAction = ({ icon: Icon, label, onClick }) => (
    <button
        type="button"
        onClick={onClick}
        className="h-11 rounded-xl bg-surface-2 hover:bg-surface-3 text-sm font-medium flex items-center justify-center gap-2 transition-colors cursor-pointer active:scale-[0.98]"
    >
        {Icon && <Icon size={16} className="text-ink-2" />}
        {label}
    </button>
);

const TodayCard = ({ todaysRoutine, pending = [], durations = null, onStartRoutine, onStartFree, onStartCardio, onImport }) => {
    // Con rutinas pendientes se sugiere la más antigua; se puede cambiar a la de hoy
    const [preferToday, setPreferToday] = useState(false);
    let draft = null;
    try {
        const stored = JSON.parse(localStorage.getItem('zenith_workout_draft'));
        if (Array.isArray(stored?.exercises) && stored.exercises.length > 0) draft = stored;
    } catch { /* Un borrador ilegible no impide empezar otro entreno. */ }
    const started = draft?.startTime || (draft?.startedAt
        ? new Date(draft.startedAt).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })
        : null);
    const oldest = pending[0] || null;
    const suggestion = !preferToday ? oldest : null;
    const routine = suggestion ? suggestion.routine : todaysRoutine;
    const extraPending = pending.length - 1;
    const canSwitch = !!oldest && oldest.routineId !== todaysRoutine?.id;
    const duration = routine ? durations?.get(routine.id)?.label : null;
    let label = 'Hoy no hay rutina asignada';
    if (suggestion) label = `Pendiente del ${suggestion.dayName}:`;
    else if (todaysRoutine) label = 'Hoy toca';
    return (
    <section className="card-hero rounded-2xl p-4 md:p-6" aria-label="Entreno de hoy">
        <div className="flex items-center justify-between gap-2">
            <p id={suggestion ? 'today-pending-label' : undefined} className={`text-sm ${suggestion ? 'text-streak font-medium' : 'text-ink-2'}`}>{label}</p>
            {suggestion && extraPending > 0 && (
                <span id="today-pending-extra" className="text-xs font-semibold px-2 py-0.5 rounded-full bg-streak/10 text-streak shrink-0">
                    +{extraPending} {extraPending === 1 ? 'pendiente' : 'pendientes'}
                </span>
            )}
        </div>
        <h2 className="text-2xl md:text-3xl font-display font-bold tracking-tight mt-0.5 break-words">
            {routine ? routine.name : 'Entreno libre'}
        </h2>
        <p className="text-sm text-ink-2 mt-1">
            {routine ? routineMeta(routine) : 'Añade ejercicios sobre la marcha'}
        </p>
        {duration && (
            <p id="today-duration" className="text-sm text-ink-2 mt-1 flex items-center gap-1.5">
                <Clock size={14} className="text-ink-3" />
                <span className="num">{duration}</span>
            </p>
        )}
        {draft && (
            <p className="text-sm text-brand mt-2" role="status">
                Entreno en curso · {draft.exercises.length} {draft.exercises.length === 1 ? 'ejercicio' : 'ejercicios'}{started ? ` · empezado ${started}` : ''}
            </p>
        )}

        <button
            type="button"
            onClick={draft || !routine ? onStartFree : () => onStartRoutine(routine)}
            className="btn-hero mt-4 w-full min-h-[52px] rounded-xl bg-accent text-black text-base font-semibold flex items-center justify-center gap-2 cursor-pointer"
        >
            <Play size={18} fill="currentColor" />
            {draft ? 'Continuar' : 'Empezar'}
        </button>

        {canSwitch && !draft && (
            <button
                id="today-switch-routine"
                type="button"
                onClick={() => setPreferToday((value) => !value)}
                className="mt-2 w-full min-h-11 px-3 rounded-xl border border-line hover:bg-surface-2 text-sm font-medium flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
                <ArrowLeftRight size={16} className="text-ink-2 shrink-0" />
                <span className="truncate">
                    {suggestion
                        ? `Cambiar a la de hoy${todaysRoutine ? `: ${todaysRoutine.name}` : ' (libre)'}`
                        : `Volver a la pendiente: ${oldest.routine?.name || ''}`}
                </span>
            </button>
        )}

        <div className={`grid gap-2 mt-2 ${routine ? 'grid-cols-3' : 'grid-cols-2'}`}>
            {routine && <SecondaryAction icon={Dumbbell} label="Libre" onClick={onStartFree} />}
            <SecondaryAction icon={Activity} label="Cardio" onClick={onStartCardio} />
            <SecondaryAction icon={UploadCloud} label="Importar" onClick={onImport} />
        </div>
    </section>
    );
};

/* ─── Semana ──────────────────────────────────────────────────────────── */
const DayDot = ({ day, index }) => {
    let style = 'bg-surface-2 text-ink-3';
    let content = null;
    let status = 'sin entreno';

    if (day.trained) {
        style = 'bg-accent text-black';
        content = <Check size={16} strokeWidth={3} />;
        status = 'entrenado';
    } else if (day.protected) {
        style = 'bg-streak/15 text-streak';
        content = <ShieldCheck size={16} />;
        status = 'protegido';
    } else if (day.isToday) {
        style = 'border-2 border-accent text-accent ring-pulse';
        status = 'hoy';
    }

    return (
        <div className="flex flex-col items-center gap-1.5">
            <div className={`pop-in w-9 h-9 rounded-full flex items-center justify-center text-sm font-medium ${style}`} style={{ '--i': index }} aria-label={`${day.label}: ${status}`}>
                {content}
            </div>
            <span className={`text-xs ${day.isToday ? 'text-white font-medium' : 'text-ink-3'}`}>{day.label}</span>
        </div>
    );
};

const LOAD_TONES = {
    high: 'bg-amber-400/10 text-amber-400',
    low: 'bg-surface-2 text-ink-2',
    ok: 'bg-accent/10 text-accent'
};

// Carga de la semana frente a la media de las 4 anteriores
const LoadIndicator = ({ load }) => {
    if (!load?.state) return null;
    const ratio = load.ratio.toLocaleString('es-ES', { maximumFractionDigits: 1 });
    return (
        <span
            id="training-load"
            data-state={load.state}
            title={`Carga semanal: ${ratio}× tu media de las 4 semanas anteriores`}
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium whitespace-nowrap ${LOAD_TONES[load.state]}`}
        >
            <Gauge size={12} />
            {load.label}
        </span>
    );
};

const WeekCard = ({ metrics, onProtectDay, load = null }) => (
    <section className="bg-surface border border-line rounded-2xl p-4 md:p-6" aria-label="Esta semana">
        <div className="flex items-baseline justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
                <h2 className="text-base font-semibold">Esta semana</h2>
                <LoadIndicator load={load} />
            </div>
            <p className="text-sm text-ink-2">
                <span className="num text-white font-semibold"><CountUp value={metrics.sessionsWeek} /></span> de {metrics.targetSessions} sesiones
            </p>
        </div>

        <div className="flex justify-between mt-4">
            {(metrics.weekDays || []).map((day, index) => <DayDot key={day.id} day={day} index={index} />)}
        </div>

        <button
            type="button"
            onClick={onProtectDay}
            className="mt-4 w-full h-11 rounded-xl bg-surface-2 hover:bg-surface-3 text-sm font-medium flex items-center justify-center gap-2 transition-colors cursor-pointer"
        >
            <ShieldCheck size={16} className="text-streak" />
            Proteger un día
        </button>
    </section>
);

/* ─── Datos rápidos ───────────────────────────────────────────────────── */
const Stat = ({ label, value, hint, suffix = '' }) => (
    <div className="bg-surface border border-line rounded-2xl p-4">
        <p className="text-sm text-ink-2">{label}</p>
        <p className="num text-3xl font-bold mt-1 leading-none">{typeof value === 'number' ? <CountUp value={value} suffix={suffix} /> : value}</p>
        {hint && <p className="text-xs text-ink-3 mt-1.5">{hint}</p>}
    </div>
);

const ChartCard = ({ title, hint, heightClass, children }) => (
    <section className="bg-surface border border-line rounded-2xl overflow-hidden">
        <div className="px-4 md:px-6 pt-4 md:pt-5 flex items-baseline justify-between gap-3">
            <h2 className="text-base font-semibold">{title}</h2>
            {hint && <span className="text-xs text-ink-3">{hint}</span>}
        </div>
        <div className={`p-2 md:p-4 ${heightClass}`}><Suspense fallback={null}>{children}</Suspense></div>
    </section>
);

/* ─── Contenido ───────────────────────────────────────────────────────── */
export const DashboardContent = ({
    userName,
    metrics,
    todaysRoutine,
    pending = [],
    routineDurations = null,
    load = null,
    wrappedCard = null,
    onStartRoutine,
    onStartFree,
    onStartCardio,
    onImport,
    onProtectDay,
    onOpenAchievements,
    penaltyCard = null,
    charts = true
}) => (
    <div className="max-w-[1400px] mx-auto px-4 md:px-8 pt-5 md:pt-10 pb-6 md:pb-16">
        <DashboardHeader userName={userName} streak={metrics.currentStreak} />

        <div className="grid grid-cols-1 xl:grid-cols-12 gap-3 md:gap-5 items-start">
            {/* En móvil las columnas se deshacen y manda el orden de cada bloque */}
            <div className="contents xl:block xl:col-span-7 xl:space-y-5">
                <div className="reveal order-1" style={{ '--i': 1 }}>
                    <TodayCard
                        todaysRoutine={todaysRoutine}
                        pending={pending}
                        durations={routineDurations}
                        onStartRoutine={onStartRoutine}
                        onStartFree={onStartFree}
                        onStartCardio={onStartCardio}
                        onImport={onImport}
                    />
                </div>
                {wrappedCard && <div className="reveal order-1" style={{ '--i': 1 }}>{wrappedCard}</div>}
                {charts && (
                    <div className="reveal order-5" style={{ '--i': 5 }}>
                        <ChartCard title="Volumen por sesión" hint="kg totales" heightClass="h-[240px] xl:h-[360px]">
                            <StatsView embed type="volume" />
                        </ChartCard>
                    </div>
                )}
            </div>

            <div className="contents xl:block xl:col-span-5 xl:space-y-5">
                <div className="reveal order-2" style={{ '--i': 2 }}>
                    <WeekCard metrics={metrics} onProtectDay={onProtectDay} load={load} />
                </div>

                {penaltyCard}

                <div className="reveal order-3 grid grid-cols-2 gap-3 md:gap-5" style={{ '--i': 3 }}>
                    <Stat label="Series efectivas" value={metrics.effectiveSetsWeek} hint="Con esfuerzo 8+" />
                    <Stat label="Consistencia" value={metrics.consistencyScore} suffix="%" hint="De tu meta semanal" />
                </div>

                <button
                    type="button"
                    onClick={onOpenAchievements}
                    style={{ '--i': 4 }}
                    className="reveal order-4 w-full bg-surface border border-line rounded-2xl p-4 flex items-center gap-3 text-left cursor-pointer hover:bg-surface-2 transition-colors"
                >
                    <div className="w-10 h-10 rounded-xl bg-accent/10 text-accent flex items-center justify-center flex-shrink-0">
                        <Trophy size={20} />
                    </div>
                    <div className="flex-1 min-w-0">
                        <p className="text-base font-semibold">Logros</p>
                        <p className="text-sm text-ink-2">Ver tu sala de trofeos</p>
                    </div>
                    <ChevronRight size={18} className="text-ink-3" />
                </button>

                {charts && (
                    <div className="reveal order-6" style={{ '--i': 6 }}>
                        <ChartCard title="Equilibrio muscular" hint="Volumen, últimos 30 días" heightClass="!p-4 md:!p-6">
                            <StatsView embed type="muscle" />
                        </ChartCard>
                    </div>
                )}
            </div>
        </div>
    </div>
);

/* ─── Dashboard ───────────────────────────────────────────────────────── */
const Dashboard = ({ onNavigate, onViewChange, isActive = true }) => {
    const { protections, protectionsMap, addProtection, updateProtection, deleteProtection } = useStreakProtections();
    const { metrics, loading } = useDashboardMetrics(protections);
    const { workouts } = useWorkouts();
    const [planData, setPlanData] = useState({ plan: null, routines: [] });
    const [protectModalOpen, setProtectModalOpen] = useState(false);
    const [showSingleUseModal, setShowSingleUseModal] = useState(false);
    const [wrappedOpen, setWrappedOpen] = useState(false);

    // La pantalla sigue montada al cambiar de pestaña: se vuelve a consultar cada vez que se muestra
    useEffect(() => {
        if (!isActive) return;
        let cancelled = false;
        const fetchPlanAndRoutines = async () => {
            const uid = auth.currentUser?.uid;
            if (!uid) return;
            try {
                const [planSnap, routinesSnap] = await Promise.all([
                    getDoc(doc(db, 'weekly_plans', uid)),
                    getDocs(query(collection(db, 'routines'), where('userId', '==', uid)))
                ]);
                if (cancelled) return;
                setPlanData({
                    plan: planSnap.exists() ? planSnap.data() : null,
                    routines: (routinesSnap?.docs || []).map((d) => ({ id: d.id, ...d.data() }))
                });
            } catch (err) {
                console.error("Error fetching today's routine:", err);
            }
        };
        fetchPlanAndRoutines();
        return () => { cancelled = true; };
    }, [isActive]);

    const { plan, routines } = planData;
    const todaysRoutine = useMemo(() => {
        const routineId = plan ? getAssignedRoutineIdForDate(plan, new Date()) : null;
        return routineId ? routines.find((r) => r.id === routineId) || null : null;
    }, [plan, routines]);
    // Solo se sugieren pendientes cuya rutina sigue existiendo
    const pending = useMemo(
        () => findPendingRoutines({ plan, workouts, routines, now: new Date() }).filter((p) => p.routine),
        [plan, workouts, routines]
    );
    const routineDurations = useMemo(() => buildRoutineDurations(routines, workouts), [routines, workouts]);
    const load = useMemo(() => getLoadTrend(workouts, new Date()), [workouts]);
    const wrappedMonth = getWrappedMonthForToday(new Date());
    const wrappedSummary = useMemo(
        () => (wrappedMonth ? buildMonthlyWrapped({ workouts, monthId: wrappedMonth }) : null),
        [workouts, wrappedMonth]
    );

    if (loading && metrics.effectiveSetsWeek === 0) return null;

    const userName = auth.currentUser?.displayName?.split(' ')[0] || 'atleta';

    return (
        <>
            <DashboardContent
                userName={userName}
                metrics={metrics}
                todaysRoutine={todaysRoutine}
                pending={pending}
                routineDurations={routineDurations}
                load={load}
                wrappedCard={wrappedSummary && !wrappedSummary.isEmpty ? (
                    <WrappedCard
                        monthName={wrappedSummary.monthName}
                        sessions={wrappedSummary.sessions.total}
                        hours={wrappedSummary.sessions.hours}
                        onOpen={() => setWrappedOpen(true)}
                    />
                ) : null}
                onStartRoutine={(routine) => onNavigate({ routine })}
                onStartFree={() => onNavigate()}
                onStartCardio={() => onViewChange('cardio')}
                onImport={() => setShowSingleUseModal(true)}
                onProtectDay={() => setProtectModalOpen(true)}
                onOpenAchievements={() => onViewChange('achievements')}
                penaltyCard={<PenaltyCard workouts={workouts} protections={protections} className="reveal order-2" style={{ '--i': 2 }} />}
            />

            {wrappedOpen && wrappedMonth && (
                <Suspense fallback={null}>
                    <WrappedStories monthId={wrappedMonth} onClose={() => setWrappedOpen(false)} />
                </Suspense>
            )}

            <SingleUseImportModal
                isOpen={showSingleUseModal}
                onClose={() => setShowSingleUseModal(false)}
                onStartSingleUseWorkout={(workoutData) => onNavigate({ routine: workoutData })}
            />

            <ProtectStreakModal
                isOpen={protectModalOpen}
                onClose={() => setProtectModalOpen(false)}
                existingProtectionsMap={protectionsMap}
                onSave={async ({ date, reason, notes, zone, isEditing }) => {
                    if (isEditing) {
                        await updateProtection({ date, reason, notes, zone });
                    } else {
                        await addProtection({ date, reason, notes, zone });
                    }
                }}
                onDelete={async (date) => {
                    await deleteProtection(date);
                }}
            />
        </>
    );
};

export default Dashboard;
