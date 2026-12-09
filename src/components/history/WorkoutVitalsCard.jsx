import React, { useMemo } from 'react';
import { HeartPulse, Droplets } from 'lucide-react';
import { ResponsiveContainer, LineChart, Line, XAxis, YAxis, Tooltip } from 'recharts';
import { Card } from '../ui/Card';

const chartAxis = { stroke: 'rgba(255,255,255,0.2)', fontSize: 11, tickLine: false, axisLine: false };
const tooltipStyle = { background: '#111', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 12, fontSize: 12 };

const Stat = ({ label, value }) => (
  <div className="flex flex-col">
    <span className="text-xs text-ink-3">{label}</span>
    <span className="num text-lg font-display font-semibold text-white leading-tight">{value}</span>
  </div>
);

/** Une las dos series por minuto del entreno en filas { m, hr, spo2 } para un solo gráfico. */
const mergeSeries = (hr = [], spo2 = []) => {
  const rows = new Map();
  for (const p of hr) rows.set(p.m, { m: p.m, hr: p.v });
  for (const p of spo2) rows.set(p.m, { ...(rows.get(p.m) || { m: p.m }), spo2: p.v });
  return [...rows.values()].sort((a, b) => a.m - b.m);
};

/** Pulso y oxígeno que midió el reloj durante el entreno (Health Connect). */
const WorkoutVitalsCard = ({ vitals }) => {
  const data = useMemo(() => mergeSeries(vitals?.heartRate?.series, vitals?.spo2?.series), [vitals]);
  if (!vitals || (!vitals.heartRate && !vitals.spo2)) return null;
  const { heartRate: hr, spo2 } = vitals;
  const hasHrSeries = data.filter((d) => d.hr != null).length > 1;
  const hasSpo2Series = data.filter((d) => d.spo2 != null).length > 1;

  return (
    <Card className="p-5 border-line bg-surface space-y-4">
      <h3 className="font-display font-bold text-accent text-sm">Constantes</h3>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {hr && (
          <div className="space-y-2">
            <div className="flex items-center gap-2 text-xs font-medium text-ink-2">
              <HeartPulse size={14} className="text-red-400" aria-hidden="true" /> Pulso (lpm)
            </div>
            <div className="grid grid-cols-3 gap-2">
              <Stat label="Media" value={hr.avg ?? '—'} />
              <Stat label="Máx." value={hr.max ?? '—'} />
              <Stat label="Mín." value={hr.min ?? '—'} />
            </div>
          </div>
        )}
        {spo2 && (
          <div className="space-y-2">
            <div className="flex items-center gap-2 text-xs font-medium text-ink-2">
              <Droplets size={14} className="text-emerald-400" aria-hidden="true" /> Oxígeno (%)
            </div>
            <div className="grid grid-cols-3 gap-2">
              <Stat label="Media" value={spo2.avg ?? '—'} />
              <Stat label="Mín." value={spo2.min ?? '—'} />
              <Stat label="Máx." value={spo2.max ?? '—'} />
            </div>
          </div>
        )}
      </div>

      {(hasHrSeries || hasSpo2Series) && (
        <div className="h-44" aria-label="Pulso y oxígeno por minuto del entreno">
          <ResponsiveContainer width="100%" height="100%" minWidth={1} minHeight={1}>
            <LineChart data={data} margin={{ top: 4, right: 4, left: -16, bottom: 0 }}>
              <XAxis dataKey="m" type="number" domain={['dataMin', 'dataMax']} {...chartAxis} tickFormatter={(m) => `${m}′`} />
              {hasHrSeries && <YAxis yAxisId="hr" {...chartAxis} width={40} domain={['dataMin - 5', 'dataMax + 5']} allowDecimals={false} />}
              {hasSpo2Series && <YAxis yAxisId="spo2" orientation="right" {...chartAxis} width={36} domain={[(min) => Math.max(80, Math.floor(min - 1)), 100]} hide={hasHrSeries} />}
              <Tooltip
                contentStyle={tooltipStyle}
                labelFormatter={(m) => `Minuto ${m}`}
                formatter={(v, key) => (key === 'hr' ? [`${v} lpm`, 'Pulso'] : [`${v} %`, 'Oxígeno'])}
              />
              {hasHrSeries && <Line yAxisId="hr" dataKey="hr" stroke="#F87171" strokeWidth={2} dot={false} connectNulls />}
              {hasSpo2Series && <Line yAxisId="spo2" dataKey="spo2" stroke="#34D399" strokeWidth={2} dot={hasHrSeries ? { r: 2 } : false} connectNulls />}
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}

      <p className="text-xs text-ink-3">Medido por el reloj (Health Connect) entre el inicio y el fin del entreno.</p>
    </Card>
  );
};

export default WorkoutVitalsCard;
