import React, { useMemo } from 'react';
import {
    Area,
    Line,
    XAxis,
    YAxis,
    CartesianGrid,
    Tooltip,
    ResponsiveContainer,
    ReferenceLine,
    ComposedChart,
} from 'recharts';
import { computeTrend, aggregateByPeriod, filterByRange } from '../../hooks/useWeightLog';
import WeightTooltip from './WeightTooltip';

const formatTickDate = (dateObj) => {
    if (!dateObj) return '';
    const months = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
    return `${dateObj.getDate()} ${months[dateObj.getMonth()]}`;
};

const WeightChart = ({ entries, range = '3m', mode = 'points', targetWeight = null }) => {
    const data = useMemo(() => {
        const inRange = filterByRange(entries, range);
        if (mode === 'weekly' || mode === 'monthly') {
            const period = mode === 'monthly' ? 'month' : 'week';
            return aggregateByPeriod(inRange, period).map((d) => ({
                ...d,
                ts: d.dateObj.getTime(),
                label: formatTickDate(d.dateObj),
            }));
        }
        return computeTrend(inRange, 14).map((d) => ({
            ...d,
            ts: d.dateObj.getTime(),
            label: formatTickDate(d.dateObj),
        }));
    }, [entries, range, mode]);

    if (!data.length) return null;

    const weights = data.map((d) => d.weight);
    const min = Math.min(...weights);
    const max = Math.max(...weights);
    const padding = Math.max((max - min) * 0.2, 1);
    const yMin = Math.floor((min - padding) * 10) / 10;
    const yMax = Math.ceil((max + padding) * 10) / 10;

    const showTrend = mode === 'points';

    return (
        <ResponsiveContainer width="100%" height="100%" minWidth={1} minHeight={1}>
            <ComposedChart data={data} margin={{ top: 16, right: 16, left: -10, bottom: 0 }}>
                <defs>
                    <linearGradient id="weightGradient" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="var(--color-accent)" stopOpacity={0.4} />
                        <stop offset="100%" stopColor="var(--color-accent)" stopOpacity={0} />
                    </linearGradient>
                </defs>

                <CartesianGrid
                    strokeDasharray="3 3"
                    stroke="rgba(255,255,255,0.03)"
                    vertical={false}
                />
                <XAxis
                    dataKey="label"
                    stroke="rgba(255,255,255,0.2)"
                    fontSize={11}
                    tick={{ fontSize: 11 }}
                    tickLine={false}
                    axisLine={false}
                    dy={10}
                    interval="preserveStartEnd"
                    minTickGap={28}
                />
                <YAxis
                    stroke="rgba(255,255,255,0.2)"
                    fontSize={11}
                    tick={{ fontSize: 11 }}
                    tickLine={false}
                    axisLine={false}
                    domain={[yMin, yMax]}
                    tickFormatter={(v) => `${v.toFixed(1)}`}
                    width={45}
                />
                <Tooltip content={<WeightTooltip />} />

                {targetWeight && (
                    <ReferenceLine
                        y={targetWeight}
                        stroke="rgba(0,238,255,0.4)"
                        strokeDasharray="6 6"
                        strokeWidth={1.5}
                        label={{
                            value: `OBJETIVO ${targetWeight} KG`,
                            position: 'insideTopRight',
                            fill: 'rgba(0,238,255,0.6)',
                            fontSize: 11,
                            fontWeight: 700,
                            letterSpacing: '0.08em',
                        }}
                    />
                )}

                {/* Area + dots: real measurements */}
                <Area
                    type="monotone"
                    dataKey="weight"
                    name="weight"
                    stroke="var(--color-accent)"
                    strokeWidth={2}
                    fillOpacity={1}
                    fill="url(#weightGradient)"
                    connectNulls={false}
                    dot={{ r: 4, fill: 'var(--color-accent)', strokeWidth: 2, stroke: '#0A0A0B' }}
                    activeDot={{ r: 6, fill: 'var(--color-accent)', strokeWidth: 3, stroke: '#0A0A0B' }}
                    isAnimationActive animationDuration={700} animationEasing="ease-out"
                />

                {/* Trend line (14d moving average) */}
                {showTrend && (
                    <Line
                        type="monotone"
                        dataKey="trend"
                        name="trend"
                        stroke="rgba(255,255,255,0.45)"
                        strokeWidth={1.5}
                        strokeDasharray="4 4"
                        dot={false}
                        activeDot={false}
                        connectNulls={false}
                        isAnimationActive animationDuration={700} animationEasing="ease-out"
                    />
                )}
            </ComposedChart>
        </ResponsiveContainer>
    );
};

export default WeightChart;
