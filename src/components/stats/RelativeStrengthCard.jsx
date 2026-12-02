import React, { useMemo, useState } from 'react';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import { Scale, AlertCircle } from 'lucide-react';
import { Card } from '../ui/Card';
import CustomTooltip from './CustomTooltip';
import { useWorkouts } from '../../context/WorkoutsContext';
import { useWeightLog } from '../../hooks/useWeightLog';
import { buildRelativeStrengthSeries, BIG_LIFTS } from '../../utils/strengthMetrics';
import { getWorkoutDate } from '../../utils/workoutDate';

const LIFT_COLORS = { squat: 'var(--color-accent)', bench: 'var(--color-accent-dark)', deadlift: '#FB923C' };
const METRICS = [
    { id: 'ratio', label: '× peso corporal' },
    { id: 'dots', label: 'DOTS' }
];

/* Fuerza relativa de los tres grandes: 1RM / peso corporal y DOTS en el tiempo. */
const RelativeStrengthCard = () => {
    const { workouts } = useWorkouts();
    const { entries, loading } = useWeightLog();
    const [metric, setMetric] = useState('ratio');

    const series = useMemo(() => {
        const sorted = [...workouts].sort((a, b) => getWorkoutDate(a) - getWorkoutDate(b));
        return buildRelativeStrengthSeries(sorted, entries);
    }, [workouts, entries]);

    const keyFor = (lift) => (metric === 'dots' ? `${lift}Dots` : lift);
    const latest = series.lifts.map((lift) => {
        const point = [...series.points].reverse().find((p) => p[lift] != null);
        return { lift, label: BIG_LIFTS.find((l) => l.id === lift)?.label, point };
    });

    return (
        <Card id="relative-strength" className="p-0 overflow-hidden rounded-2xl border-line">
            <div className="p-4 md:p-6 border-b border-line bg-surface flex flex-wrap justify-between items-center gap-3 text-left">
                <div className="flex items-center gap-3">
                    <div className="p-2 bg-accent/10 rounded-xl">
                        <Scale size={16} className="text-accent" />
                    </div>
                    <h3 className="text-xs font-semibold text-white/60 leading-none">Fuerza relativa</h3>
                </div>
                <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-background border border-line" role="tablist" aria-label="Métrica de fuerza relativa">
                    {METRICS.map((m) => (
                        <button
                            key={m.id}
                            id={`relative-metric-${m.id}`}
                            type="button"
                            role="tab"
                            aria-selected={metric === m.id}
                            onClick={() => setMetric(m.id)}
                            className={`h-7 px-3 rounded-lg text-xs font-medium transition-colors cursor-pointer ${metric === m.id ? 'bg-surface-3 text-white' : 'text-ink-2 hover:text-white'}`}
                        >
                            {m.label}
                        </button>
                    ))}
                </div>
            </div>

            {!loading && !series.hasWeights ? (
                <div id="relative-strength-no-weights" className="p-6 flex items-start gap-3 text-sm text-ink-2" role="status">
                    <AlertCircle size={18} className="text-amber-400 shrink-0 mt-0.5" />
                    <p>Registra tu peso corporal en la sección Peso para ver tu fuerza relativa y tu puntuación DOTS.</p>
                </div>
            ) : series.points.length === 0 ? (
                <div className="p-6 text-sm text-ink-2" role="status">
                    {loading ? 'Cargando pesajes…' : 'Aún no hay sentadilla, press banca ni peso muerto registrados.'}
                </div>
            ) : (
                <>
                    <div className="grid grid-cols-3 gap-2 p-4 md:px-6">
                        {latest.map(({ lift, label, point }) => (
                            <div key={lift} className="rounded-xl bg-surface-2 p-3 min-w-0">
                                <p className="text-[11px] text-ink-2 flex items-center gap-1.5 truncate">
                                    <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: LIFT_COLORS[lift] }} />
                                    {label}
                                </p>
                                <p className="num text-xl font-semibold mt-1">{point[lift].toLocaleString('es-ES')}×</p>
                                <p className="num text-xs text-ink-3">DOTS {point[`${lift}Dots`]?.toLocaleString('es-ES') ?? '—'}</p>
                            </div>
                        ))}
                    </div>
                    <div className="px-2 pb-4 md:px-6 md:pb-6 h-[260px] md:h-[320px]">
                        <ResponsiveContainer width="100%" height="100%" minWidth={1} minHeight={1}>
                            <LineChart data={series.points} margin={{ top: 10, right: 10, left: -8, bottom: 0 }}>
                                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.03)" vertical={false} />
                                <XAxis dataKey="label" stroke="rgba(255,255,255,0.2)" fontSize={11} tick={{ fontSize: 11 }} tickLine={false} axisLine={false} dy={10} interval="preserveStartEnd" minTickGap={24} />
                                <YAxis stroke="rgba(255,255,255,0.2)" fontSize={11} tick={{ fontSize: 11 }} tickLine={false} axisLine={false} width={40} domain={['auto', 'auto']} />
                                <Tooltip content={<CustomTooltip />} />
                                {series.lifts.map((lift) => (
                                    <Line
                                        key={`${lift}-${metric}`}
                                        type="monotone"
                                        dataKey={keyFor(lift)}
                                        name={BIG_LIFTS.find((l) => l.id === lift)?.label}
                                        stroke={LIFT_COLORS[lift]}
                                        strokeWidth={2.5}
                                        dot={{ r: 2.5 }}
                                        connectNulls
                                        isAnimationActive
                                        animationDuration={700}
                                    />
                                ))}
                            </LineChart>
                        </ResponsiveContainer>
                    </div>
                </>
            )}
        </Card>
    );
};

export default RelativeStrengthCard;
