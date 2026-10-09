/**
 * Resolver for 'peso_corporal' section.
 */

import { filterByRange } from '../rangeResolver.js';

export function resolveWeightSection(sectionConfig = {}, rawData = {}) {
  const weightEntries = Array.isArray(rawData.weightEntries) ? rawData.weightEntries : [];
  const rangeConfig = sectionConfig.range || '30d';

  const filtered = filterByRange(weightEntries, rangeConfig)
    .map(e => ({
      fecha: e.date || e.fecha || '',
      peso_kg: e.weight !== undefined && e.weight !== null ? Number(e.weight) : null,
      nota: e.note || e.nota || null
    }))
    .filter(e => e.fecha && e.peso_kg !== null && !isNaN(e.peso_kg))
    .sort((a, b) => a.fecha.localeCompare(b.fecha));

  // Calculate 7-day trend weight from all weight entries sorted
  let pesoTendencial7d = null;
  const sortedAll = [...weightEntries]
    .map(e => ({ fecha: e.date || e.fecha, peso: Number(e.weight) }))
    .filter(e => e.fecha && !isNaN(e.peso) && e.peso > 0)
    .sort((a, b) => a.fecha.localeCompare(b.fecha));

  if (sortedAll.length > 0) {
    const lastEntry = sortedAll[sortedAll.length - 1];
    const [ly, lm, ld] = lastEntry.fecha.split('-').map(Number);
    const lastDate = new Date(ly, lm - 1, ld);
    const cutoff7d = new Date(lastDate);
    cutoff7d.setDate(cutoff7d.getDate() - 7);

    const last7dDocs = sortedAll.filter(e => {
      const [ey, em, ed] = e.fecha.split('-').map(Number);
      if (!ey) return false;
      const d = new Date(ey, em - 1, ed);
      return d >= cutoff7d && d <= lastDate;
    });

    if (last7dDocs.length > 0) {
      const sum = last7dDocs.reduce((acc, curr) => acc + curr.peso, 0);
      pesoTendencial7d = Number((sum / last7dDocs.length).toFixed(1));
    }
  }

  return {
    total_registros: filtered.length,
    primer_registro: filtered.length > 0 ? filtered[0] : null,
    ultimo_registro: filtered.length > 0 ? filtered[filtered.length - 1] : null,
    peso_tendencial_7d_kg: pesoTendencial7d,
    historial: filtered
  };
}
