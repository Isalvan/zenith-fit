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
import { doc, onSnapshot, setDoc } from 'firebase/firestore';
import { toDateId } from '../utils/dateUtils';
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
    { id: 'all', label: 'Todo' },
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
            <span className="text-7xl md:text-9xl font-display font-semibold leading-tight text-ink-3">
                —
            </span>
        );
    }

    return (
        <span className="text-7xl md:text-9xl font-display font-semibold leading-tight text-white">
            {display.toFixed(1)}
        </span>
    );
};

/* ─── KPI ─────────────────────────────────────────────────────────────── */
const KPI = ({ label, value, sub, accent = false }) => (
    <div className="flex flex-col gap-1.5 min-w-0">
        <p className="text-xs font-semibold text-ink-2 truncate">
            {label}
        </p>
        <p
            className={`text-xl md:text-2xl font-display font-semibold italic leading-none ${
                accent ? 'text-accent' : 'text-white'
            }`}
        >
            {value}
        </p>
        {sub && (
            <p className="text-xs font-bold text-ink-2 truncate">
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
            <p className="text-xs font-semibold text-ink-2 truncate">
                {label}
            </p>
            <p className={`text-xl md:text-2xl font-display font-semibold leading-none ${color} flex items-center gap-2`}>
                <Icon size={18} />
                {isUp ? '+' : ''}{delta.toFixed(1)} kg
            </p>
            {daysAgo != null && (
                <p className="text-xs font-bold text-ink-2 truncate">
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
            className="mb-5 md:mb-8"
        >
            <div className="flex items-center justify-between mb-6">
                <div className="flex items-center gap-2">
                    <Scale size={14} className="text-accent" />
                    <span className="text-xs md:text-sm font-semibold text-ink-2">
                        Registro de peso
                    </span>
                </div>
            </div>

            <div className="flex flex-col md:flex-row md:items-end justify-between gap-8 mb-10">
                <div>
                    <p className="text-ink-3 font-display font-semibold text-sm md:text-base mb-2">
                        {latest ? 'Último registro' : 'Sin registros'}
                    </p>
                    <div className="flex items-baseline gap-3">
                        <AnimatedWeight value={latest?.weight ?? null} />
                        {latest && (
                            <span className="text-2xl md:text-4xl font-display font-semibold text-ink-3">
                                kg
                            </span>
                        )}
                    </div>
                    {latest && (
                        <p className="text-xs font-bold text-ink-2 mt-3">
                            {lastStr} · hace {daysSinceLast} {daysSinceLast === 1 ? 'día' : 'días'}
                        </p>
                    )}
                    {!latest && (
                        <p className="text-xs md:text-sm text-ink-2 mt-4 max-w-md font-medium leading-relaxed ">
                            Registra cuando quieras — semanal, mensual, a tu ritmo.
                        </p>
                    )}
                </div>

                <div className="flex-shrink-0">
                    <Button
                        onClick={onLog}
                        className="px-8 py-6 md:py-7 text-base font-semibold bg-accent text-black border-none"
                        icon={Plus}
                    >
                        {latest && daysSinceLast === 0 ? 'Actualizar hoy' : 'Nuevo pesaje'}
                    </Button>
                </div>
            </div>

            {latest && (
                <div className="grid grid-cols-2 md:grid-cols-5 gap-4 md:gap-6 p-5 md:p-7 rounded-2xl bg-surface border border-line">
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

            <p className="text-xs font-semibold text-white/15 mt-4 text-right">
                Hoy: {todayStr}
            </p>
        </motion.header>
    );
};

/* ─── Empty state ─────────────────────────────────────────────────────── */
const EmptyState = ({ onLog }) => (
    <Card className="p-10 md:p-16 rounded-2xl border-line bg-surface text-center">
        <div className="flex flex-col items-center gap-6 max-w-md mx-auto">
            <div className="p-5 bg-accent/10 rounded-2xl text-accent">
                <Scale size={32} strokeWidth={2.5} />
            </div>
            <div className="space-y-3">
                <h3 className="text-2xl md:text-4xl font-display font-semibold tracking-tight ">
                    Registra tu primer pesaje.
                </h3>
                <p className="text-xs md:text-sm text-ink-2 font-bold leading-relaxed">
                    Sin presión de cadencia. Cuando quieras, donde quieras —<br />
                    el progreso se ve a largo plazo.
                </p>
            </div>
            <Button
                onClick={onLog}
                className="mt-2 px-8 py-5 text-base font-semibold bg-accent text-black border-none"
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
        <div className="flex items-center gap-1 p-1 rounded-xl bg-surface border border-line">
            {RANGES.map((r) => (
                <button
                    key={r.id}
                    onClick={() => setRange(r.id)}
                    className={`px-3 py-1.5 rounded-lg text-[0.6rem] font-semibold uppercase  transition-all ${
                        range === r.id
                            ? 'bg-accent/15 text-accent'
                            : 'text-ink-2 hover:text-white/70'
                    }`}
                >
                    {r.label}
                </button>
            ))}
        </div>

        <div className="flex items-center gap-1 p-1 rounded-xl bg-surface border border-line">
            {MODES.map((m) => {
                const Icon = m.icon;
                return (
                    <button
                        key={m.id}
                        onClick={() => setMode(m.id)}
                        className={`px-3 py-1.5 rounded-lg text-[0.6rem] font-semibold uppercase  transition-all flex items-center gap-1.5 ${
                            mode === m.id
                                ? 'bg-accent/15 text-accent'
                                : 'text-ink-2 hover:text-white/70'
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
/* Peso objetivo: se edita aquí y se guarda en los ajustes del usuario */
const TargetWeightRow = ({ value }) => {
    const [draft, setDraft] = useState(null);
    const isEditing = draft !== null;

    const save = async () => {
        if (!auth.currentUser) return;
        const parsed = parseFloat(String(draft).replace(',', '.'));
        try {
            await setDoc(
                doc(db, 'user_settings', auth.currentUser.uid),
                { targetWeight: isNaN(parsed) || parsed <= 0 ? null : parsed, updatedAt: new Date() },
                { merge: true }
            );
            setDraft(null);
        } catch (err) {
            console.error('Error al guardar el peso objetivo:', err);
        }
    };

    return (
        <div className="reveal bg-surface border border-line rounded-2xl p-4 mb-3 flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-accent/10 text-accent flex items-center justify-center shrink-0">
                <Target size={20} />
            </div>
            <div className="flex-1 min-w-0">
                <p className="text-sm text-ink-2">Peso objetivo</p>
                {isEditing ? (
                    <input
                        autoFocus
                        type="number"
                        inputMode="decimal"
                        step="0.1"
                        value={draft}
                        onChange={(e) => setDraft(e.target.value)}
                        onKeyDown={(e) => e.key === 'Enter' && save()}
                        placeholder="kg"
                        className="w-28 h-10 mt-1 px-3 rounded-lg bg-surface-2 border border-transparent text-white num font-semibold focus:outline-none focus:border-accent select-text"
                    />
                ) : (
                    <p className="num text-lg font-semibold">{value ? `${value} kg` : 'Sin definir'}</p>
                )}
            </div>
            {isEditing && (
                <button type="button" onClick={() => setDraft(null)} className="h-10 px-3 rounded-xl text-sm font-medium text-ink-2 cursor-pointer">
                    Cancelar
                </button>
            )}
            <button
                type="button"
                onClick={() => (isEditing ? save() : setDraft(value ? String(value) : ''))}
                className={`h-10 px-4 rounded-xl text-sm font-medium cursor-pointer ${isEditing ? 'bg-accent text-black font-semibold' : 'bg-surface-2 hover:bg-surface-3'}`}
            >
                {isEditing ? 'Guardar' : (value ? 'Cambiar' : 'Definir')}
            </button>
        </div>
    );
};

const WeightView = () => {
    const weightLog = useWeightLog();
    const { entries, loading, upsertEntry, deleteEntry, latest, daysSinceLast } = weightLog;

    const [modalOpen, setModalOpen] = useState(false);
    const [editingEntry, setEditingEntry] = useState(null);

    const [range, setRange] = useState('3m');
    const [mode, setMode] = useState('points');

    const [targetWeight, setTargetWeight] = useState(null);
    const [goalDirection, setGoalDirection] = useState(null);
    const [legacyWeight, setLegacyWeight] = useState(null);

    useEffect(() => {
        if (!auth.currentUser) return;
        const ref = doc(db, 'user_settings', auth.currentUser.uid);
        const unsub = onSnapshot(ref, (snap) => {
            if (!snap.exists()) return;
            const data = snap.data();
            const t = parseFloat(data.targetWeight);
            setTargetWeight(isNaN(t) || t <= 0 ? null : t);
            const legacy = parseFloat(data.weight);
            setLegacyWeight(isNaN(legacy) || legacy <= 0 ? null : legacy);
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
        <div className="max-w-[1400px] mx-auto px-4 md:px-8 pt-5 md:pt-10 pb-8 select-none">
            <WeightHero
                derived={derived}
                daysSinceLast={daysSinceLast}
                onLog={openLog}
                goalDirection={goalDirection}
            />

            <TargetWeightRow value={targetWeight} />

            {entries.length === 0 ? (
                <>
                    <EmptyState onLog={openLog} />
                    {legacyWeight && (
                        <button
                            type="button"
                            onClick={() => upsertEntry({ date: toDateId(new Date()), weight: legacyWeight, note: 'Importado del perfil' })}
                            className="w-full h-12 mt-3 rounded-xl bg-surface-2 hover:bg-surface-3 text-sm font-medium flex items-center justify-center gap-2 transition-colors cursor-pointer"
                        >
                            <Scale size={16} className="text-ink-2" />
                            Usar {legacyWeight} kg del perfil antiguo como primer registro
                        </button>
                    )}
                </>
            ) : (
                <div className="space-y-3 md:space-y-5">
                    <Card className="p-0 overflow-hidden rounded-2xl border-line">
                        <div className="p-4 md:p-6 flex flex-wrap justify-between items-center gap-4 border-b border-line bg-surface">
                            <div className="flex items-center gap-4">
                                <div className="p-2 bg-accent/10 rounded-xl">
                                    <TrendingUp size={16} className="text-accent" />
                                </div>
                                <h2 className="text-xs md:text-sm font-semibold text-white/60 ">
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

                    <Card className="p-0 overflow-hidden rounded-2xl border-line">
                        <div className="p-4 md:p-6 flex items-center gap-4 border-b border-line bg-surface">
                            <div className="p-2 bg-accent/10 rounded-xl">
                                <Calendar size={16} className="text-accent" />
                            </div>
                            <h2 className="text-xs md:text-sm font-semibold text-white/60 ">
                                Historial
                            </h2>
                            <span className="ml-auto text-xs font-semibold text-ink-2 ">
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
