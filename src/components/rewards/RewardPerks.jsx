import React, { useMemo } from 'react';
import { Crown, Flame, Heart, Medal } from 'lucide-react';
import { useRewards } from '../../context/RewardsContext';
import { useDashboardMetrics } from '../../hooks/useDashboardMetrics';
import { useStreakProtections } from '../../hooks/useStreakProtections';

/* Mejoras visuales que dan los nodos del árbol de logros (reward.perk en el catálogo). */

// G1 · Guardián de la Racha: llama con la racha actual en la barra de navegación
const NavFlameInner = ({ onClick }) => {
  const { protections } = useStreakProtections();
  const { metrics } = useDashboardMetrics(protections);
  const streak = metrics?.currentStreak || 0;
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex items-center gap-1 h-9 px-2.5 rounded-full bg-streak/10 text-streak cursor-pointer"
      title={`Racha actual: ${streak} ${streak === 1 ? 'día' : 'días'}`}
      aria-label={`Racha actual: ${streak} ${streak === 1 ? 'día' : 'días'}`}
    >
      <Flame size={17} className={streak > 0 ? 'nav-flame' : 'opacity-50'} fill={streak > 0 ? 'currentColor' : 'none'} />
      <span className="num text-sm font-semibold">{streak}</span>
    </button>
  );
};

export const NavFlame = ({ onClick }) => {
  const { hasPerk } = useRewards();
  return hasPerk('nav_flame') ? <NavFlameInner onClick={onClick} /> : null;
};

// T2 · Forjador de Metales: placa metálica en la cabecera de Análisis
export const MetalBadge = () => {
  const { hasPerk } = useRewards();
  if (!hasPerk('metal_badge')) return null;
  return (
    <span className="metal-badge inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[0.6875rem] font-bold tracking-wide uppercase" title="Recompensa: Forjador de Metales">
      <Medal size={13} /> Forjador de Metales
    </span>
  );
};

// M1 · Ritmo Constante: frecuencia cardíaca destacada en el registro de cardio
export const HeartRateHighlight = ({ value, className = '' }) => {
  const { hasPerk } = useRewards();
  if (!(Number(value) > 0)) return null;
  if (!hasPerk('cardio_heart')) return null;
  return (
    <span className={`inline-flex items-center gap-1 text-rose-400 font-semibold ${className}`}>
      <Heart size={13} fill="currentColor" className="heart-beat" /> {value} ppm
    </span>
  );
};

// M3 · Espartano Incansable: corona en el resumen de cardio
export const CardioCrown = () => {
  const { hasPerk } = useRewards();
  if (!hasPerk('cardio_crown')) return null;
  return (
    <span className="inline-flex items-center justify-center w-9 h-9 rounded-xl bg-[#F59E0B]/15 text-[#F5C542] align-middle" title="Recompensa: Espartano Incansable">
      <Crown size={20} fill="currentColor" />
    </span>
  );
};

// APEX · Zenith Prime: partículas doradas en el panel de inicio
export const GoldParticles = () => {
  const { hasPerk } = useRewards();
  const particles = useMemo(() => Array.from({ length: 18 }, (_, i) => ({
    left: `${(i * 37) % 100}%`,
    size: 3 + ((i * 7) % 5),
    duration: 7 + ((i * 13) % 8),
    delay: -((i * 11) % 14),
  })), []);
  if (!hasPerk('gold_particles')) return null;
  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-x-0 bottom-0 h-[70vh] overflow-hidden" style={{ zIndex: -1 }}>
      {particles.map((p, i) => (
        <span
          key={i}
          className="gold-particle"
          style={{ left: p.left, width: p.size, height: p.size, animationDuration: `${p.duration}s`, animationDelay: `${p.delay}s` }}
        />
      ))}
    </div>
  );
};

// Título elegido en el árbol
export const TitleChip = ({ className = '' }) => {
  const { title } = useRewards();
  if (!title) return null;
  return <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full border border-accent/30 bg-accent/10 text-accent text-xs font-semibold ${className}`}>{title}</span>;
};
