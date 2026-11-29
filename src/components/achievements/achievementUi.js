// Colores por nivel y formato compartidos por la vista de logros y la celebración.
import { ACHIEVEMENTS_BY_ID, LEVELS } from '../../utils/achievements/catalog';

// Bronce, plata, oro y «zenith» (el cian de la app). Clases literales para que Tailwind las detecte.
export const LEVEL_STYLES = [
  { text: 'text-ink-3', border: 'border-line', bg: 'bg-surface-2', bar: 'bg-surface-3', hex: '#737680' },
  { text: 'text-[#D08B4F]', border: 'border-[#D08B4F]/40', bg: 'bg-[#D08B4F]/10', bar: 'bg-[#D08B4F]', hex: '#D08B4F' },
  { text: 'text-[#C7CED8]', border: 'border-[#C7CED8]/40', bg: 'bg-[#C7CED8]/10', bar: 'bg-[#C7CED8]', hex: '#C7CED8' },
  { text: 'text-[#EAB308]', border: 'border-[#EAB308]/45', bg: 'bg-[#EAB308]/10', bar: 'bg-[#EAB308]', hex: '#EAB308' },
  { text: 'text-accent', border: 'border-accent/50', bg: 'bg-accent/10', bar: 'bg-accent', hex: '#00EEFF' },
];

export const levelStyle = (level) => LEVEL_STYLES[Math.max(0, Math.min(4, level || 0))];
export const levelMeta = (level) => LEVELS[level - 1] || null;

export const formatNumber = (value, decimals = 0) => Number(value || 0).toLocaleString('es-ES', {
  maximumFractionDigits: decimals,
});

// Valor en la unidad del logro (el tonelaje se guarda en kg y se enseña en t)
export const formatAmount = (value, unit, divisor = 1) => {
  if (value == null) return '';
  const scaled = value / divisor;
  const decimals = unit === '×' ? 2 : Number.isInteger(scaled) ? 0 : 1;
  return unit === '×' ? `${formatNumber(scaled, decimals)}×` : `${formatNumber(scaled, decimals)} ${unit}`;
};

export const levelLabel = (achievementId, level) => {
  const definition = ACHIEVEMENTS_BY_ID[achievementId];
  if (!definition) return '';
  if (definition.levelLabels) return definition.levelLabels[level - 1] || '';
  return formatAmount(definition.thresholds[level - 1], definition.unit, definition.divisor);
};

const dateFormatter = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
export const formatDayId = (dayId) => {
  if (!dayId) return null;
  const parsed = new Date(`${dayId}T00:00:00Z`);
  return Number.isNaN(parsed.getTime()) ? null : dateFormatter.format(parsed);
};
