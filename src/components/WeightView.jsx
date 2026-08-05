import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
    Scale,
    TrendingUp,
    TrendingDown,
    Minus,
    Plus,
    Calendar,
    Target,
    LineChart as LineChartIcon,
    BarChart3,
} from 'lucide-react';
import { doc, onSnapshot } from 'firebase/firestore';
import { db, auth } from '../firebase';
import { Card } from './ui/Card';
import { Button } from './ui/Button';
import { Badge } from './ui/Badge';
import { useWeightLog } from '../hooks/useWeightLog';
import LogWeightModal from './weight/LogWeightModal';
import WeightChart from './weight/WeightChart';
import WeightHistoryList from './weight/WeightHistoryList';

const RANGES = [
    { id: '7d', label: '7D' },
    { id: '1m', label: '1M' },
    { id: '3m', label: '3M' },
    { id: '1y', label: '1A' },
    { id: 'all', label: 'TODO' },
];

const MODES = [
    { id: 'points', label: 'Puntos', icon: LineChartIcon },
    { id: 'weekly', label: 'Sem.', icon: BarChart3 },
    { id: 'monthly', label: 'Mes.', icon: BarChart3 },
];

/* ─── Animated number ─────────────────────────────────────────────────── */
const AnimatedWeight = ({ value }) => {
    const [display, setDisplay] = useState(value ?? 0);

    useEffect(() => {
        if (value == null) return;
        const start = display;
        const end = value;
        if (start === end) return;
        const duration = 600;
        const startTime = performance.now();
        let raf;
        const step = (now) => {
            const t = Math.min(1, (now - startTime) / duration);
            const eased = 1 - Math.pow(1 - t, 3);
            const current = start + (end - start) * eased;
            setDisplay(current);
            if (t < 1) raf = requestAnimationFrame(step);
        };
        raf = requestAnimationFrame(step);
        return () => cancelAnimationFrame(raf);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [value]);

    if (value == null) {
        return (
            <span className="text-7xl md:text-9xl font-display font-black italic leading-[0.85] text-white/20">
                —
            </span>
        );
    }

    return (
        <span className="text-7xl md:text-9xl font-display font-black italic leading-[0.85] bg-zenith-gradient bg-clip-text text-transparent">
            {display.toFixed(1)}
        </span>
    );
};

/* ─── KPI ─────────────────────────────────────────────────────────────── */
const KPI = ({ label, value, sub, accent = false }) => (
    <div className="flex flex-col gap-1.5 min-w-0">
        <p className="text-[0.6rem] font-black text-white/30 uppercase tracking-widest truncate">
            {label}
        </p>
        <p
            className={`text-xl md:text-2xl font-display font-black italic leading-none ${
                accent ? 'text-accent' : 'text-white'
            }`}
        >
            {value}
        </p>
        {sub && (
            <p className="text-[0.6rem] font-bold text-white/30 uppercase tracking-wider truncate">
                {sub}
            </p>
        )}
    </div>
);

const DeltaKPI = ({ label, delta, daysAgo, goalDirection }) => {
    if (delta == null) {
        return <KPI label={label} value="—" sub="primer registro" />;
    }
    if (delta === 0) {
        return (
            <KPI
                label={label}
                value="0.0 kg"
                sub={daysAgo != null ? `hace ${daysAgo} d.` : null}
            />
        );
    }
    const isUp = delta > 0;
    /*
     * goalDirection: 'lose' | 'gain' | null
     * Color verde = vas hacia tu objetivo
     */
    let color = 'text-white';
    if (goalDirection === 'lose') color = isUp ? 'text-orange-400' : 'text-emerald-400';
    else if (goalDirection === 'gain') color = isUp ? 'text-emerald-400' : 'text-orange-400';

    const Icon = isUp ? TrendingUp : TrendingDown;
    return (
        <div className="flex flex-col gap-1.5 min-w-0">
            <p className="text-[0.6rem] font-black text-white/30 uppercase tracking-widest truncate">
                {label}
            </p>
            <p className={`text-xl md:text-2xl font-display font-black italic leading-none ${color} flex items-center gap-2`}>
                <Icon size={18} />
                {isUp ? '+' : ''}{delta.toFixed(1)} kg
            </p>
            {daysAgo != null && (
                <p className="text-[0.6rem] font-bold text-white/30 uppercase tracking-wider truncate">
                    hace {daysAgo} d.
                </p>
            )}
        </div>
    );
};

/* ─── Hero ────────────────────────────────────────────────────────────── */
const WeightHero = ({ derived, daysSinceLast, onLog, goalDirection }) => {
    const { latest, deltaSinceLast, deltaSinceFirstOfMonth, trend7d, totalEntries } = derived;
    const today = new Date();
    const months = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
    const todayStr = `${today.getDate()} ${months[today.getMonth()]} ${today.getFullYear()}`;

    const lastDate = latest?.dateObj;
    const lastStr = lastDate
        ? `${lastDate.getDate()} ${months[lastDate.getMonth()]}`
        : '—';

    return (
        <motion.header
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            className="mb-10 md:mb-16"
        >
            <div className="flex items-center justify-between mb-6">
                <div className="flex items-center gap-2">
                    <Scale size={14} className="text-accent" />
                    <span className="text-xs md:text-sm font-black tracking-[0.3em] uppercase text-white/30">
                        Registro de peso <span className="text-accent ml-2 text-[10px]">v1.2</span>
                    </span>
                </div>
                <Badge variant="muted" className="text-[0.55rem] md:text-xs tracking-[0.2em] font-black uppercase">
                    Body Tracking
                </Badge>
            </div>

            <div className="flex flex-col md:flex-row md:items-end justify-between gap-8 mb-10">
                <div>
                    <p className="text-white/20 font-display font-black text-sm md:text-base uppercase tracking-[0.15em] italic mb-2">
                        {latest ? 'Último registro' : 'Sin registros'}
                    </p>
                    <div className="flex items-baseline gap-3">
                        <AnimatedWeight value={latest?.weight ?? null} />
                        {latest && (
                            <span className="text-2xl md:text-4xl font-display font-black italic text-white/20">
                                kg
                            </span>
                        )}
                    </div>
                    {latest && (
                        <p className="text-[0.65rem] md:text-xs font-bold text-white/30 uppercase tracking-widest mt-3">
                            {lastStr} · hace {daysSinceLast} {daysSinceLast === 1 ? 'día' : 'días'}
                        </p>
                    )}
                    {!latest && (
                        <p className="text-xs md:text-sm text-white/40 mt-4 max-w-md font-medium leading-relaxed uppercase tracking-widest">
                            Registra cuando quieras — semanal, mensual, a tu ritmo.
                        </p>
                    )}
                </div>

                <div className="flex-shrink-0">
                    <Button
                        onClick={onLog}
                        className="px-8 py-6 md:py-7 text-base font-black italic shadow-[0_15px_40px_rgba(var(--accent-rgb),0.3)] bg-accent text-black border-none"
                        icon={Plus}
                    >
                        {latest && daysSinceLast === 0 ? 'Actualizar hoy' : 'Nuevo pesaje'}
                    </Button>
                </div>
            </div>

            {latest && (
                <div className="grid grid-cols-2 md:grid-cols-5 gap-4 md:gap-6 p-5 md:p-7 rounded-3xl bg-white/[0.02] border border-white/5">
                    <KPI 
                        label="Peso Tendencial (7D)" 
                        value={trend7d != null ? `${trend7d.toFixed(1)} kg` : '—'} 
                        sub="media 7 días" 
                        accent 
                    />
                    <DeltaKPI
                        label="Δ vs anterior"
                        delta={deltaSinceLast}
                        daysAgo={
                            derived.previous
                                ? Math.round((latest.dateObj - derived.previous.dateObj) / 86400000)
                                : null
                        }
                        goalDirection={goalDirection}
                    />
                    <DeltaKPI
                        label="Δ este mes"
                        delta={deltaSinceFirstOfMonth}
                        daysAgo={null}
                        goalDirection={goalDirection}
                    />
                    <KPI label="Mín / Máx" value={`${derived.min?.toFixed(1)} – ${derived.max?.toFixed(1)}`} sub="histórico" />
                    <KPI label="Registros" value={totalEntries} sub="totales" />
                </div>
            )}

            <p className="text-[0.55rem] font-black text-white/15 uppercase tracking-[0.4em] mt-4 text-right">
                Hoy: {todayStr}
            </p>
        </motion.header>
    );
};

/* ─── Empty state ─────────────────────────────────────────────────────── */
const EmptyState = ({ onLog }) => (
    <Card className="p-10 md:p-16 rounded-3xl md:rounded-[2.5rem] border-white/5 bg-white/[0.01] text-center">
        <div className="flex flex-col items-center gap-6 max-w-md mx-auto">
            <div className="p-5 bg-accent/10 rounded-2xl text-accent">
                <Scale size={32} strokeWidth={2.5} />
            </div>
            <div className="space-y-3">
                <h3 className="text-2xl md:text-4xl font-display font-black uppercase tracking-tight italic">
                    Registra tu primer pesaje.
                </h3>
                <p className="text-xs md:text-sm text-white/40 uppercase tracking-widest font-bold leading-relaxed">
                    Sin presión de cadencia. Cuando quieras, donde quieras —<br />
                    el progreso se ve a largo plazo.
                </p>
            </div>
            <Button
                onClick={onLog}
                className="mt-2 px-8 py-5 text-base font-black italic shadow-[0_15px_40px_rgba(var(--accent-rgb),0.3)] bg-accent text-black border-none"
                icon={Plus}
            >
                Crear primer registro
            </Button>
        </div>
    </Card>
);

/* ─── Chart controls ──────────────────────────────────────────────────── */
const ChartControls = ({ range, setRange, mode, setMode }) => (
    <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 rounded-xl bg-white/[0.02] border border-white/5">
            {RANGES.map((r) => (
                <button
                    key={r.id}
                    onClick={() => setRange(r.id)}
                    className={`px-3 py-1.5 rounded-lg text-[0.6rem] font-black uppercase tracking-widest transition-all ${
                        range === r.id
                            ? 'bg-accent/15 text-accent'
                            : 'text-white/40 hover:text-white/70'
                    }`}
                >
                    {r.label}
                </button>
            ))}
        </div>

        <div className="flex items-center gap-1 p-1 rounded-xl bg-white/[0.02] border border-white/5">
            {MODES.map((m) => {
                const Icon = m.icon;
                return (
                    <button
                        key={m.id}
                        onClick={() => setMode(m.id)}
                        className={`px-3 py-1.5 rounded-lg text-[0.6rem] font-black uppercase tracking-widest transition-all flex items-center gap-1.5 ${
                            mode === m.id
                                ? 'bg-accent/15 text-accent'
                                : 'text-white/40 hover:text-white/70'
                        }`}
                    >
                        <Icon size={11} />
                        {m.label}
                    </button>
                );
            })}
        </div>
    </div>
);

/* ─── WeightView ──────────────────────────────────────────────────────── */
const WeightView = () => {
    const weightLog = useWeightLog();
    const { entries, loading, upsertEntry, deleteEntry, latest, daysSinceLast } = weightLog;

    const [modalOpen, setModalOpen] = useState(false);
    const [editingEntry, setEditingEntry] = useState(null);

    const [range, setRange] = useState('3m');
    const [mode, setMode] = useState('points');

    const [targetWeight, setTargetWeight] = useState(null);
    const [goalDirection, setGoalDirection] = useState(null);

    useEffect(() => {
        if (!auth.currentUser) return;
        const ref = doc(db, 'user_settings', auth.currentUser.uid);
        const unsub = onSnapshot(ref, (snap) => {
            if (!snap.exists()) return;
            const data = snap.data();
            const t = parseFloat(data.targetWeight);
            setTargetWeight(isNaN(t) || t <= 0 ? null : t);
            const g = (data.goal || '').toLowerCase();
            if (g.includes('grasa') || g.includes('definici')) setGoalDirection('lose');
            else if (g.includes('hipertrofia') || g.includes('músculo') || g.includes('musculo'))
                setGoalDirection('gain');
            else setGoalDirection(null);
        });
        return () => unsub();
    }, []);

    const openLog = () => {
        setEditingEntry(null);
        setModalOpen(true);
    };
    const openEdit = (entry) => {
        setEditingEntry(entry);
        setModalOpen(true);
    };

    const handleSaveEntry = async (newData) => {
        if (editingEntry && newData.date !== editingEntry.date) {
            const collision = entries.find(
                (e) => e.id === newData.date && e.id !== editingEntry.id
            );
            if (collision) throw new Error('DATE_CONFLICT');
            await upsertEntry(newData);
            await deleteEntry(editingEntry.id);
            return;
        }
        await upsertEntry(newData);
    };

    const derived = {
        latest,
        previous: weightLog.previous,
        deltaSinceLast: weightLog.deltaSinceLast,
        deltaSinceFirstOfMonth: weightLog.deltaSinceFirstOfMonth,
        trend7d: weightLog.trend7d,
        min: weightLog.min,
        max: weightLog.max,
        totalEntries: weightLog.totalEntries,
    };

    if (loading) return null;

    return (
        <div className="max-w-[1400px] mx-auto px-4 md:px-[5%] py-8 md:py-16 pb-32 select-none">
            <WeightHero
                derived={derived}
                daysSinceLast={daysSinceLast}
                onLog={openLog}
                goalDirection={goalDirection}
            />

            {entries.length === 0 ? (
                <EmptyState onLog={openLog} />
            ) : (
                <div className="space-y-6 md:space-y-12">
                    <Card className="p-0 overflow-hidden rounded-3xl md:rounded-[2.5rem] border-white/5">
                        <div className="p-6 md:p-8 flex flex-wrap justify-between items-center gap-4 border-b border-white/5 bg-white/[0.02]">
                            <div className="flex items-center gap-4">
                                <div className="p-2 bg-accent/10 rounded-xl">
                                    <TrendingUp size={16} className="text-accent" />
                                </div>
                                <h2 className="text-xs md:text-sm font-black text-white/60 tracking-[0.3em] uppercase">
                                    Evolución
                                </h2>
                            </div>
                            <ChartControls range={range} setRange={setRange} mode={mode} setMode={setMode} />
                        </div>
                        <div className="p-4 md:p-8 h-[320px] md:h-[420px]">
                            <WeightChart
                                entries={entries}
                                range={range}
                                mode={mode}
                                targetWeight={targetWeight}
                            />
                        </div>
                    </Card>

                    <Card className="p-0 overflow-hidden rounded-3xl md:rounded-[2.5rem] border-white/5">
                        <div className="p-6 md:p-8 flex items-center gap-4 border-b border-white/5 bg-white/[0.02]">
                            <div className="p-2 bg-accent/10 rounded-xl">
                                <Calendar size={16} className="text-accent" />
                            </div>
                            <h2 className="text-xs md:text-sm font-black text-white/60 tracking-[0.3em] uppercase">
                                Historial
                            </h2>
                            <span className="ml-auto text-[0.6rem] font-black text-white/30 uppercase tracking-widest">
                                {entries.length} {entries.length === 1 ? 'registro' : 'registros'}
                            </span>
                        </div>
                        <div className="p-4 md:p-8">
                            <WeightHistoryList
                                entries={entries}
                                onEdit={openEdit}
                                onDelete={deleteEntry}
                            />
                        </div>
                    </Card>
                </div>
            )}

            <LogWeightModal
                isOpen={modalOpen}
                onClose={() => {
                    setModalOpen(false);
                    setEditingEntry(null);
                }}
                onSave={handleSaveEntry}
                lastEntry={latest}
                editingEntry={editingEntry}
            />
        </div>
    );
};

export default WeightView;
