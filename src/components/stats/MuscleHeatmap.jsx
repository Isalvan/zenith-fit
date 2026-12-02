import React, { useState, useMemo } from 'react';
import { AlertTriangle } from 'lucide-react';
import { toSentenceCase } from '../../utils/formatText';
import { getDaysSinceStimulus, getChainImbalance } from '../../utils/muscleFreshness';

const GROUPS = ['PECHO', 'ESPALDA', 'PIERNAS', 'HOMBROS', 'BRAZOS', 'CORE'];

const IDLE = [42, 45, 52];      // músculo sin trabajo
const DEFAULT_ACCENT = [0, 238, 255];   // músculo con más volumen (color de acento del tema)
const accentRgb = () => {
  try {
    const parts = getComputedStyle(document.documentElement).getPropertyValue('--accent-rgb').split(',').map(Number);
    return parts.length === 3 && parts.every(Number.isFinite) ? parts : DEFAULT_ACCENT;
  } catch {
    return DEFAULT_ACCENT;
  }
};
const BODY = '#1D1F24';         // cabeza, manos, pies: no son grupos musculares
const GAP = '#141518';          // separación entre piezas (color de la tarjeta)

const mix = (t) => {
  const accent = accentRgb();
  return `rgb(${IDLE.map((c, i) => Math.round(c + (accent[i] - c) * t)).join(',')})`;
};

/* Mitad izquierda de cada vista; la derecha es su espejo. viewBox 120 × 250, eje en x = 60 */
const FRONT = [
  { group: 'HOMBROS', d: 'M43 45 C33 44 26 51 27 62 C31 59 37 57 42 57 Z' },
  { group: 'PECHO', d: 'M59 46 H46 C42 50 41 60 44 66 C49 70 55 70 59 68 Z' },
  { group: 'BRAZOS', d: 'M27 65 C31 61 37 60 41 61 C42 73 40 86 37 94 H28 C25 85 25 74 27 65 Z' },
  { group: 'BRAZOS', d: 'M27 98 H37 C37 110 34 122 31 131 H25 C23 120 24 108 27 98 Z' },
  { group: 'CORE', d: 'M59 72 C54 74 49 73 45 70 C45 84 47 97 50 108 H59 Z' },
  { group: 'PIERNAS', d: 'M59 113 H46 C40 130 41 154 47 172 H57 C60 152 60 132 59 113 Z' },
  { group: 'PIERNAS', d: 'M47 178 H57 C59 194 58 214 55 230 H50 C45 216 43 196 47 178 Z' },
];

const BACK = [
  { group: 'HOMBROS', d: 'M43 45 C33 44 26 51 27 62 C31 59 37 57 42 57 Z' },
  { group: 'ESPALDA', d: 'M59 42 C54 43 49 44 46 46 C44 52 44 58 45 62 C50 60 55 59 59 59 Z' },
  { group: 'ESPALDA', d: 'M59 62 C54 62 49 63 44 66 C44 80 47 94 51 104 H59 Z' },
  { group: 'BRAZOS', d: 'M27 65 C31 61 37 60 41 61 C42 73 40 86 37 94 H28 C25 85 25 74 27 65 Z' },
  { group: 'BRAZOS', d: 'M27 98 H37 C37 110 34 122 31 131 H25 C23 120 24 108 27 98 Z' },
  { group: 'PIERNAS', d: 'M59 108 H49 C44 114 43 125 46 131 C51 135 56 134 59 131 Z' },
  { group: 'PIERNAS', d: 'M59 135 C55 138 50 138 45 135 C42 148 43 161 47 172 H57 C59 160 60 147 59 135 Z' },
  { group: 'PIERNAS', d: 'M47 178 H57 C59 194 58 214 55 230 H50 C45 216 43 196 47 178 Z' },
];

const NEUTRAL = [
  'M54 32 H60 V42 C56 42 53 43 50 44 C52 41 54 37 54 32 Z',   // cuello
  'M25 134 H31 C32 139 31 144 28 146 C25 144 24 139 25 134 Z', // mano
  'M50 233 H55 C56 238 55 242 52 243 H47 C47 239 48 236 50 233 Z', // pie
];

const Figure = ({ parts, label, colorOf }) => {
  const half = (
    <>
      {NEUTRAL.map((d) => <path key={d} d={d} fill={BODY} />)}
      {parts.map((part, i) => <path key={part.d} d={part.d} fill={colorOf(part.group)} className="pop-in" style={{ '--i': i, transformBox: 'fill-box', transformOrigin: 'center' }} />)}
    </>
  );

  return (
    <figure className="flex flex-col items-center gap-2 m-0">
      <svg viewBox="18 4 84 242" className="h-48 md:h-56 w-auto" role="img" aria-label={`Vista ${label.toLowerCase()}`}>
        <g stroke={GAP} strokeWidth="1.6" strokeLinejoin="round">
          <ellipse cx="60" cy="19" rx="10.5" ry="12.5" fill={BODY} />
          {half}
          <g transform="translate(120 0) scale(-1 1)">{half}</g>
        </g>
      </svg>
      <figcaption className="text-xs text-ink-3">{label}</figcaption>
    </figure>
  );
};

/* Equilibrio muscular: figura coloreada por volumen y reparto en barras, o modo olvidados */
const MuscleHeatmap = ({ data = {}, maxVolume = 1, workouts = [], daysSince: propsDaysSince, now }) => {
  const [mode, setMode] = useState('volume'); // 'volume' | 'forgotten'

  const daysSince = useMemo(
    () => propsDaysSince || getDaysSinceStimulus(workouts, now),
    [propsDaysSince, workouts, now]
  );
  const imbalance = useMemo(() => getChainImbalance(daysSince), [daysSince]);

  const names = [...GROUPS, ...Object.keys(data).filter((m) => !GROUPS.includes(m) && data[m] > 0)];
  const total = names.reduce((acc, m) => acc + (data[m] || 0), 0);
  const rows = names
    .map((name) => ({ name, volume: data[name] || 0 }))
    .sort((a, b) => b.volume - a.volume);

  const forgottenGroups = useMemo(() => {
    const candidateNames = [...GROUPS, ...Object.keys(daysSince || {}).filter((m) => !GROUPS.includes(m))];
    return candidateNames
      .filter((name) => typeof daysSince?.[name] === 'number' && daysSince[name] >= 7)
      .sort((a, b) => (daysSince[b] || 0) - (daysSince[a] || 0));
  }, [daysSince]);

  const hasAnyStimulus = useMemo(
    () => Object.values(daysSince || {}).some((d) => d !== null),
    [daysSince]
  );

  // En volumen escala con respecto al máximo; en olvidados t = max(0, 1 - días/10)
  const colorOf = (group) => {
    if (mode === 'forgotten') {
      const days = daysSince?.[group];
      if (days === null || days === undefined) return mix(0);
      const t = Math.max(0, 1 - days / 10);
      return mix(t);
    }
    const volume = data[group] || 0;
    return volume > 0 ? mix(0.25 + 0.75 * (volume / maxVolume)) : mix(0);
  };

  return (
    <div className="w-full space-y-4">
      {/* Selector pequeño «Volumen / Olvidados» */}
      <div className="flex justify-end w-full">
        <div
          className="inline-flex p-0.5 rounded-xl bg-surface-2 border border-line text-xs"
          role="tablist"
          aria-label="Modo de silueta"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'volume'}
            onClick={() => setMode('volume')}
            className={`px-3 py-1 rounded-lg font-medium transition-colors cursor-pointer ${
              mode === 'volume' ? 'bg-surface-3 text-white' : 'text-ink-2 hover:text-white'
            }`}
          >
            Volumen
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'forgotten'}
            onClick={() => setMode('forgotten')}
            className={`px-3 py-1 rounded-lg font-medium transition-colors cursor-pointer ${
              mode === 'forgotten' ? 'bg-surface-3 text-white' : 'text-ink-2 hover:text-white'
            }`}
          >
            Olvidados
          </button>
        </div>
      </div>

      <div className="w-full flex flex-col sm:flex-row items-center gap-5 sm:gap-6">
        <div className="shrink-0">
          <div className="flex gap-5">
            <Figure parts={FRONT} label="Frontal" colorOf={colorOf} />
            <Figure parts={BACK} label="Dorsal" colorOf={colorOf} />
          </div>
          <div className="flex items-center justify-center gap-2 mt-3 text-xs text-ink-3" aria-hidden="true">
            {mode === 'volume' ? 'Menos' : '+10 días'}
            <span
              className="w-16 h-1.5 rounded-full"
              style={{ background: `linear-gradient(to right, ${mix(0)}, ${mix(1)})` }}
            />
            {mode === 'volume' ? 'Más' : 'Hoy'}
          </div>
        </div>

        {mode === 'volume' ? (
          total === 0 ? (
            <p className="flex-1 text-sm text-ink-2 text-center">Aún no hay entrenos en los últimos 30 días.</p>
          ) : (
            <ul className="flex-1 w-full space-y-3">
              {rows.map(({ name, volume }, i) => {
                const share = Math.round((volume / total) * 100);
                const width = volume > 0 ? Math.max((volume / maxVolume) * 100, 2) : 0;
                return (
                  <li key={name} className="grid grid-cols-[4.75rem_1fr_2.5rem] items-center gap-3">
                    <span className={`text-sm truncate ${volume > 0 ? 'text-white' : 'text-ink-3'}`}>
                      {toSentenceCase(name)}
                    </span>
                    <div className="h-2 rounded-full bg-surface-2 overflow-hidden" aria-hidden="true">
                      <div
                        className="bar-grow h-full rounded-full"
                        style={{ width: `${width}%`, background: colorOf(name), '--i': i }}
                      />
                    </div>
                    <span className={`num text-sm text-right ${volume > 0 ? 'text-ink-2' : 'text-ink-3'}`}>
                      {volume > 0 ? `${share}%` : '–'}
                    </span>
                  </li>
                );
              })}
            </ul>
          )
        ) : (
          <div className="flex-1 w-full space-y-3 self-center">
            {imbalance && (
              <div
                role="status"
                className="flex items-center gap-2.5 p-3 rounded-xl bg-streak/10 border border-streak/20 text-streak text-xs font-medium"
              >
                <AlertTriangle size={15} className="shrink-0" />
                <span>{imbalance.message}</span>
              </div>
            )}

            {!hasAnyStimulus ? (
              <p className="text-sm text-ink-2 text-center py-4">Aún no hay entrenos registrados.</p>
            ) : forgottenGroups.length === 0 ? (
              <p className="text-sm text-ink-2 text-center py-4">
                Todos los grupos al día (menos de 7 días sin estímulo).
              </p>
            ) : (
              <div className="space-y-2">
                <p className="text-xs font-semibold text-ink-3 uppercase tracking-wider">Sin estímulo reciente</p>
                <ul className="space-y-2">
                  {forgottenGroups.map((name) => {
                    const days = daysSince[name];
                    return (
                      <li
                        key={name}
                        className="flex items-center justify-between py-2 px-3 rounded-xl bg-surface-2/60 border border-line text-sm"
                      >
                        <span className="text-white/90 font-medium">
                          {toSentenceCase(name)} <span className="text-ink-3 mx-1">·</span>{' '}
                          <span className="num text-ink-2 font-semibold">
                            {days} {days === 1 ? 'día' : 'días'}
                          </span>
                        </span>
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: colorOf(name) }}
                          aria-hidden="true"
                        />
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

export default MuscleHeatmap;
