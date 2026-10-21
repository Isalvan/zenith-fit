import React from 'react';
import { EyeOff } from 'lucide-react';
import { ACHIEVEMENTS_BY_ID, LEVELS } from '../../utils/achievements/catalog';
import { formatAmount, formatDayId, levelLabel, levelMeta, levelStyle } from './achievementUi';
import AchievementIcon from './AchievementIcon';

// Tarjeta de un logro: nivel actual, escalones, progreso al siguiente y fecha de consecución
const AchievementCard = ({ result, isNew = false }) => {
  const definition = ACHIEVEMENTS_BY_ID[result.id];
  const { level, maxLevel } = result;
  const style = levelStyle(level);

  // Los secretos no se enseñan hasta conseguirlos
  if (definition.secret && level === 0) {
    return (
      <article className="bg-surface border border-dashed border-line rounded-2xl p-5 flex items-center gap-4" aria-label="Logro secreto">
        <div className="w-12 h-12 rounded-xl bg-surface-2 border border-line flex items-center justify-center text-ink-3 shrink-0">
          <EyeOff size={20} />
        </div>
        <div>
          <h3 className="font-display font-semibold text-ink-2">Logro secreto</h3>
          <p className="text-xs text-ink-3 mt-1">Sigue entrenando para descubrirlo.</p>
        </div>
      </article>
    );
  }

  const meta = levelMeta(level);
  const achievedOn = level > 0 ? formatDayId(result.levelDates[level - 1]) : null;
  const isMax = level >= maxLevel;
  const unit = result.unit;
  const divisor = result.progressLabel ? 1 : definition.divisor || 1;

  return (
    <article
      className={`relative bg-surface border rounded-2xl p-5 flex flex-col gap-4 overflow-hidden ${level > 0 ? style.border : 'border-line'}`}
      aria-label={definition.name}
      data-level={level}
    >
      {level === 4 && <div className="absolute -top-16 -right-16 w-40 h-40 rounded-full bg-accent/10 blur-3xl pointer-events-none" />}
      <div className="flex items-start gap-4">
        <div className={`w-12 h-12 rounded-xl border flex items-center justify-center shrink-0 ${style.bg} ${style.border} ${style.text}`}>
          <AchievementIcon name={definition.icon} size={22} />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 flex-wrap">
            <h3 className="font-display font-semibold text-white leading-tight">{definition.name}</h3>
            {isNew && <span className="px-1.5 py-0.5 rounded-md text-[0.625rem] font-semibold bg-accent/15 text-accent border border-accent/30">Nuevo</span>}
          </div>
          <p className={`text-xs font-semibold mt-1 ${style.text}`}>
            {meta ? `Nivel ${meta.roman} · ${meta.name}` : 'Sin desbloquear'}
          </p>
        </div>
      </div>

      <p className="text-xs text-ink-2 leading-relaxed">{definition.description}</p>

      {/* Escalones I-IV con su color */}
      <ol className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${maxLevel}, minmax(0, 1fr))` }} aria-label="Niveles">
        {LEVELS.slice(0, maxLevel).map((item) => {
          const reached = level >= item.level;
          const tier = levelStyle(item.level);
          return (
            <li
              key={item.level}
              title={levelLabel(definition.id, item.level)}
              className={`rounded-lg border px-1.5 py-1 text-center ${reached ? `${tier.bg} ${tier.border} ${tier.text}` : 'border-line text-ink-3'}`}
            >
              <span className="block text-[0.6875rem] font-bold">{item.roman}</span>
              <span className="block text-[0.625rem] truncate opacity-80">{levelLabel(definition.id, item.level)}</span>
            </li>
          );
        })}
      </ol>

      <div className="mt-auto space-y-2">
        <div className="flex items-baseline justify-between gap-2 text-xs">
          <span className="text-ink-3">{isMax ? 'Nivel máximo' : result.progressLabel || 'Hacia el siguiente nivel'}</span>
          <span className="font-mono text-ink-2 whitespace-nowrap">
            {formatAmount(result.current, unit, divisor)}
            {!isMax && result.target != null && <> / {formatAmount(result.target, unit, divisor)}</>}
          </span>
        </div>
        <div
          className="h-1.5 w-full bg-surface-2 rounded-full overflow-hidden"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(result.ratio * 100)}
          aria-label={`Progreso de ${definition.name}`}
        >
          <div className={`h-full rounded-full ${isMax ? levelStyle(4).bar : levelStyle(Math.min(level + 1, 4)).bar}`} style={{ width: `${Math.round(result.ratio * 100)}%` }} />
        </div>
        {achievedOn && <p className="text-[0.6875rem] text-ink-3">Conseguido el {achievedOn}</p>}
      </div>
    </article>
  );
};

export default AchievementCard;
