import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
    Footprints, Moon, HeartPulse, Heart, Droplets, Activity, Flame, Route, RefreshCw, Smartphone, Plus, Watch, Settings2,
} from 'lucide-react';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, LineChart, Line } from 'recharts';
import { authSession } from '../data/session';
import { Card } from './ui/Card';
import { Button } from './ui/Button';
import { useToast } from './ui/Toast';
import { useHealthDaily } from '../hooks/useHealthDaily';
import { HEALTH_SYNC_EVENT } from '../hooks/useHealthSync';
import { isNativeApp } from '../native/platform';
import { toDateId } from '../utils/dateUtils';

const fmtInt = (n) => (n == null ? '—' : Math.round(n).toLocaleString('es-ES'));
const fmtSleep = (min) => (min == null ? '—' : `${Math.floor(min / 60)} h ${String(Math.round(min % 60)).padStart(2, '0')} min`);
const shortDay = (id) => {
    const [, m, d] = id.split('-');
    return `${Number(d)}/${Number(m)}`;
};
const hhmm = (iso) => (iso ? new Date(iso).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' }) : null);

const Metric = ({ icon: Icon, label, value, sub }) => (
    <Card className="p-4 flex flex-col gap-1.5 min-w-0">
        <div className="flex items-center gap-2 text-ink-3 text-xs font-medium">
            <Icon size={14} aria-hidden="true" />
            <span className="truncate">{label}</span>
        </div>
        <div className="text-2xl font-display font-semibold text-white leading-tight">{value}</div>
        {sub && <div className="text-xs text-ink-3 truncate">{sub}</div>}
    </Card>
);

const SleepStages = ({ sleep }) => {
    if (sleep?.deep == null) return null;
    const parts = [
        { key: 'deep', label: 'Profundo', color: 'bg-indigo-500' },
        { key: 'rem', label: 'REM', color: 'bg-sky-400' },
        { key: 'light', label: 'Ligero', color: 'bg-cyan-200' },
        { key: 'awake', label: 'Despierto', color: 'bg-amber-400' },
    ];
    const total = parts.reduce((s, p) => s + (sleep[p.key] || 0), 0) || 1;
    return (
        <Card className="p-4 flex flex-col gap-3">
            <div className="text-xs font-medium text-ink-3">Fases del sueño</div>
            <div className="flex h-3 rounded-full overflow-hidden" aria-hidden="true">
                {parts.map((p) => <div key={p.key} className={p.color} style={{ width: `${((sleep[p.key] || 0) / total) * 100}%` }} />)}
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                {parts.map((p) => (
                    <div key={p.key} className="flex items-center gap-1.5 text-ink-2">
                        <span className={`w-2 h-2 rounded-full ${p.color}`} aria-hidden="true" />
                        {p.label}: <span className="text-white">{fmtSleep(sleep[p.key] || 0)}</span>
                    </div>
                ))}
            </div>
        </Card>
    );
};

const chartAxis = { stroke: 'rgba(255,255,255,0.2)', fontSize: 11, tickLine: false, axisLine: false };
const tooltipStyle = { background: '#111', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 12, fontSize: 12 };

const TrendChart = ({ title, data, dataKey, kind = 'bar', format = fmtInt, color = '#00EEFF' }) => {
    if (!data.some((d) => d[dataKey] != null)) return null;
    const Chart = kind === 'bar' ? BarChart : LineChart;
    return (
        <Card className="p-4">
            <div className="text-xs font-medium text-ink-3 mb-3">{title}</div>
            <div className="h-40">
                <ResponsiveContainer width="100%" height="100%" minWidth={1} minHeight={1}>
                    <Chart data={data} margin={{ top: 4, right: 4, left: -16, bottom: 0 }}>
                        <XAxis dataKey="label" {...chartAxis} interval="preserveStartEnd" />
                        <YAxis {...chartAxis} width={44} domain={kind === 'line' ? ['dataMin - 3', 'dataMax + 3'] : [0, 'auto']} />
                        <Tooltip contentStyle={tooltipStyle} cursor={{ fill: 'rgba(255,255,255,0.04)' }} formatter={(v) => [format(v), title]} labelFormatter={(l) => l} />
                        {kind === 'bar'
                            ? <Bar dataKey={dataKey} fill={color} radius={[4, 4, 0, 0]} />
                            : <Line dataKey={dataKey} stroke={color} strokeWidth={2} dot={false} connectNulls />}
                    </Chart>
                </ResponsiveContainer>
            </div>
        </Card>
    );
};

/** Sincronización y entrenos del reloj: solo en la app Android. */
const NativePanel = ({ onSynced }) => {
    const toast = useToast();
    const uid = authSession.currentUser?.uid;
    const [status, setStatus] = useState(null);
    const [busy, setBusy] = useState(false);
    const [workouts, setWorkouts] = useState(null);
    const [importing, setImporting] = useState(null);

    const refreshStatus = useCallback(async () => {
        const hc = await import('../native/healthConnect');
        const s = await hc.healthStatus();
        setStatus({ ...s, lastSync: uid ? hc.lastHealthSync(uid) : null });
        if (s.state === 'ready' && uid) hc.listWatchWorkouts(uid).then(setWorkouts).catch(() => setWorkouts([]));
    }, [uid]);

    useEffect(() => {
        void refreshStatus();
        const onSync = () => { void refreshStatus(); onSynced?.(); };
        window.addEventListener(HEALTH_SYNC_EVENT, onSync);
        return () => window.removeEventListener(HEALTH_SYNC_EVENT, onSync);
    }, [refreshStatus, onSynced]);

    const connect = async () => {
        setBusy(true);
        try {
            const hc = await import('../native/healthConnect');
            await hc.requestHealthAccess();
            const result = await hc.syncHealth(uid, { force: true });
            toast(result.state === 'ready' ? `Health Connect conectado · ${result.days} días` : 'No se ha dado ningún permiso', result.state === 'ready' ? 'success' : 'warning');
            await refreshStatus();
        } catch (e) {
            console.error(e);
            toast('No se ha podido conectar con Health Connect', 'error');
        } finally {
            setBusy(false);
        }
    };

    const sync = async () => {
        setBusy(true);
        try {
            const hc = await import('../native/healthConnect');
            const result = await hc.syncHealth(uid);
            toast(`Sincronizado · ${result.days} días${result.weights ? ` · ${result.weights} pesajes` : ''}`, 'success');
            await refreshStatus();
        } catch (e) {
            console.error(e);
            toast('Error al sincronizar', 'error');
        } finally {
            setBusy(false);
        }
    };

    const addWorkout = async (w) => {
        setImporting(w.id);
        try {
            const hc = await import('../native/healthConnect');
            await hc.importWatchWorkout(uid, w);
            setWorkouts((list) => list.filter((x) => x.id !== w.id));
            toast('Entreno añadido al historial', 'success');
        } catch (e) {
            console.error(e);
            toast('No se ha podido añadir el entreno', 'error');
        } finally {
            setImporting(null);
        }
    };

    if (!status) return null;

    if (status.state === 'unsupported') {
        return (
            <Card className="p-4 text-sm text-ink-2">
                Health Connect no está disponible en este móvil ({status.reason}). Instálalo o actualízalo desde Google Play.
            </Card>
        );
    }

    if (status.state === 'needs-permission') {
        return (
            <Card className="p-5 flex flex-col gap-3">
                <div className="text-white font-medium">Conecta Health Connect</div>
                <p className="text-sm text-ink-2">
                    Zenith leerá pasos, sueño, pulso, oxígeno en sangre, peso y entrenos que guardan tu reloj y otras apps. Solo lectura.
                </p>
                <Button onClick={connect} disabled={busy} icon={HeartPulse}>Dar permisos</Button>
            </Card>
        );
    }

    return (
        <>
            <div className="flex flex-wrap items-center gap-2">
                <Button variant="secondary" onClick={sync} disabled={busy} icon={RefreshCw} className={busy ? '[&_svg]:animate-spin' : ''}>Sincronizar</Button>
                <Button variant="ghost" onClick={() => import('../native/healthConnect').then((hc) => hc.openHealthConnectSettings())} icon={Settings2}>Permisos</Button>
                {status.lastSync && (
                    <span className="text-xs text-ink-3">Última: {new Date(status.lastSync).toLocaleString('es-ES', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</span>
                )}
            </div>
            {workouts?.length > 0 && (
                <Card className="p-4 flex flex-col gap-3">
                    <div className="flex items-center gap-2 text-xs font-medium text-ink-3"><Watch size={14} aria-hidden="true" /> Entrenos del reloj sin añadir</div>
                    <ul className="flex flex-col divide-y divide-line">
                        {workouts.map((w) => (
                            <li key={w.id} className="flex items-center gap-3 py-2.5">
                                <div className="min-w-0 flex-1">
                                    <div className="text-sm text-white truncate">{w.workoutType} · {Math.round(w.duration / 60)} min{w.totalDistance ? ` · ${(w.totalDistance / 1000).toFixed(2)} km` : ''}</div>
                                    <div className="text-xs text-ink-3 truncate">{shortDay(w.date)} {hhmm(w.startDate)}{w.sourceName ? ` · ${w.sourceName}` : ''}</div>
                                </div>
                                <Button variant="secondary" className="px-3 py-2" onClick={() => addWorkout(w)} disabled={importing === w.id} icon={Plus} ariaLabel="Añadir como cardio">Añadir</Button>
                            </li>
                        ))}
                    </ul>
                </Card>
            )}
        </>
    );
};

const HealthView = () => {
    const { entries, loading } = useHealthDaily(90);
    const native = isNativeApp();

    const today = toDateId(new Date());
    const latest = useMemo(() => [...entries].reverse().find((e) => e.date <= today), [entries, today]);
    const lastSleep = useMemo(() => [...entries].reverse().find((e) => e.sleep?.minutes), [entries]);

    const last14 = useMemo(() => entries.slice(-14).map((e) => ({
        label: shortDay(e.date),
        steps: e.steps ?? null,
        sleepH: e.sleep?.minutes != null ? Math.round((e.sleep.minutes / 60) * 10) / 10 : null,
        restingHr: e.restingHr ?? null,
        spo2: e.spo2?.avg ?? null,
    })), [entries]);

    return (
        <div className="max-w-5xl mx-auto px-4 md:px-6 py-6 md:py-10 flex flex-col gap-4">
            <header className="flex flex-col gap-1">
                <h1 className="text-2xl md:text-3xl font-display font-semibold text-white">Salud</h1>
                <p className="text-sm text-ink-3">
                    {latest ? `Datos de ${latest.date === today ? 'hoy' : shortDay(latest.date)} desde Health Connect` : 'Pasos, sueño, pulso y oxígeno desde Health Connect'}
                </p>
            </header>

            {native ? <NativePanel /> : (
                <Card className="p-4 flex items-center gap-3 text-sm text-ink-2">
                    <Smartphone size={18} className="text-ink-3 shrink-0" aria-hidden="true" />
                    Estos datos llegan desde la app de Zenith para Android, que los lee de Health Connect al abrirla.
                </Card>
            )}

            {loading ? null : !latest && !lastSleep ? (
                <Card className="p-6 text-sm text-ink-3 text-center">Todavía no hay datos de salud.</Card>
            ) : (
                <>
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                        <Metric icon={Footprints} label="Pasos" value={fmtInt(latest?.steps)} sub={latest?.distanceKm != null ? `${latest.distanceKm.toLocaleString('es-ES')} km` : null} />
                        <Metric icon={Moon} label="Sueño" value={fmtSleep(lastSleep?.sleep?.minutes)} sub={lastSleep?.sleep?.start ? `${hhmm(lastSleep.sleep.start)} – ${hhmm(lastSleep.sleep.end)}` : null} />
                        <Metric icon={Heart} label="Pulso en reposo" value={latest?.restingHr != null ? `${latest.restingHr} lpm` : '—'} sub={latest?.hrv != null ? `VFC ${latest.hrv} ms` : null} />
                        <Metric icon={HeartPulse} label="Pulso del día" value={latest?.heartRate?.avg != null ? `${latest.heartRate.avg} lpm` : '—'} sub={latest?.heartRate?.min != null ? `mín. ${latest.heartRate.min} · máx. ${latest.heartRate.max ?? '—'}` : null} />
                        <Metric icon={Droplets} label="Oxígeno en sangre" value={latest?.spo2?.avg != null ? `${latest.spo2.avg} %` : '—'} sub={latest?.spo2?.min != null ? `mín. ${latest.spo2.min} %` : null} />
                        <Metric icon={Flame} label="Calorías activas" value={latest?.activeKcal != null ? `${fmtInt(latest.activeKcal)} kcal` : '—'} />
                        <Metric icon={Activity} label="Respiración" value={latest?.respRate != null ? `${latest.respRate} rpm` : '—'} />
                        <Metric icon={Route} label="VO2 máx." value={latest?.vo2max != null ? latest.vo2max : '—'} />
                    </div>

                    <SleepStages sleep={lastSleep?.sleep} />

                    <div className="grid md:grid-cols-2 gap-3">
                        <TrendChart title="Pasos (14 días)" data={last14} dataKey="steps" />
                        <TrendChart title="Horas de sueño (14 días)" data={last14} dataKey="sleepH" color="#818CF8" format={(v) => `${v} h`} />
                        <TrendChart title="Pulso en reposo" data={last14} dataKey="restingHr" kind="line" color="#F87171" format={(v) => `${v} lpm`} />
                        <TrendChart title="Oxígeno en sangre" data={last14} dataKey="spo2" kind="line" color="#34D399" format={(v) => `${v} %`} />
                    </div>
                </>
            )}
        </div>
    );
};

export default HealthView;
