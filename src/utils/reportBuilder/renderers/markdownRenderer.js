import { prepareReportForOutput, roundForOutput } from './presentation.js';

const fmt = (v) => (typeof v === 'number' ? String(roundForOutput(v)) : String(v));
const kg = (v) => (v === null || v === undefined || v === '' ? '' : `${fmt(v)}kg`);
const has = (v) => v !== null && v !== undefined && v !== '';

/**
 * Builds a Markdown table, hiding columns whose cells are all empty and
 * returning '' when there are no rows (no empty tables).
 */
function table(columns, rows) {
  if (!rows || rows.length === 0) return '';
  const visible = columns.filter(c => rows.some(r => has(c.get(r))));
  if (visible.length === 0) return '';
  let md = `| ${visible.map(c => c.title).join(' | ')} |\n| ${visible.map(() => ':---').join(' | ')} |\n`;
  rows.forEach((r, i) => {
    md += `| ${visible.map(c => {
      const cell = c.get(r, i);
      return has(cell) ? String(cell).replace(/\|/g, '\\|').replace(/\r?\n/g, ' ') : '-';
    }).join(' | ')} |\n`;
  });
  return md + '\n';
}

function renderWeight(pc) {
  if (!pc) return '';
  let md = `## Peso Corporal\n`;
  const line = [];
  if (has(pc.total_registros)) line.push(`Registros: ${pc.total_registros}`);
  if (pc.primer_registro) line.push(`Inicial: ${kg(pc.primer_registro.peso_kg)} (${pc.primer_registro.fecha})`);
  if (pc.ultimo_registro) line.push(`Último: ${kg(pc.ultimo_registro.peso_kg)} (${pc.ultimo_registro.fecha})`);
  if (has(pc.peso_tendencial_7d_kg)) line.push(`Tendencial (7D): ${kg(pc.peso_tendencial_7d_kg)}`);
  if (line.length) md += line.join(' | ') + '\n\n';
  else md += '\n';
  md += table([
    { title: 'Fecha', get: w => w.fecha },
    { title: 'Peso', get: w => kg(w.peso_kg) },
    { title: 'Nota', get: w => w.nota }
  ], pc.historial);
  return md;
}

function seriesRows(series) {
  const rows = [];
  (series || []).forEach((s, i) => {
    rows.push({ idx: String(i + 1), tipo: s.tipo_serie, s });
    (s.drops || []).forEach((d, j) => rows.push({ idx: `${i + 1}.${j + 1}`, tipo: 'drop', s: d, scale: s.escala_esfuerzo }));
  });
  return rows;
}

function renderSeriesTable(series, sessionScale) {
  const effort = (r) => {
    if (!has(r.s.esfuerzo)) return null;
    const scale = r.s.escala_esfuerzo || r.scale || sessionScale;
    return scale ? `${fmt(r.s.esfuerzo)} (${scale})` : fmt(r.s.esfuerzo);
  };
  return table([
    { title: '#', get: r => r.idx },
    { title: 'Tipo', get: r => r.tipo },
    { title: 'Peso', get: r => kg(r.s.peso_kg) },
    { title: 'Reps', get: r => r.s.repeticiones_completadas },
    { title: 'Esfuerzo', get: effort },
    { title: '1RM Est.', get: r => kg(r.s['1rm_estimado_kg']) }
  ], seriesRows(series));
}

function renderWorkouts(ent) {
  if (!ent) return '';
  let md = `## Resumen de Entrenamientos\n`;
  if (has(ent.total_sesiones)) md += `- Sesiones analizadas: ${ent.total_sesiones}\n`;
  if (has(ent.volumen_acumulado_kg)) md += `- Volumen acumulado: ${kg(ent.volumen_acumulado_kg)}\n`;
  if (has(ent.repeticiones_totales)) md += `- Repeticiones totales: ${ent.repeticiones_totales}\n`;
  if (has(ent.rpe_promedio_global)) md += `- RPE promedio: ${fmt(ent.rpe_promedio_global)}\n`;
  md += '\n';

  const sessions = Array.isArray(ent.sesiones_detalle) ? ent.sesiones_detalle : [];
  if (sessions.length === 0) return md;

  md += `### Detalle de Sesiones\n\n`;
  sessions.forEach(s => {
    const ctx = s.contexto || {};
    md += `#### ${[s.fecha, s.etiqueta_temporal].filter(has).join(' — ')}\n`;
    const parts = [];
    if (has(ctx.duracion_minutos)) parts.push(`Duración: ${fmt(ctx.duracion_minutos)} min`);
    if (has(ctx.volumen_sesion_kg)) parts.push(`Volumen: ${kg(ctx.volumen_sesion_kg)}`);
    if (has(ctx.rpe_promedio_sesion)) parts.push(`RPE Medio: ${fmt(ctx.rpe_promedio_sesion)}`);
    if (parts.length) md += parts.join(' | ') + '\n';
    if (has(ctx.notas_atleta)) md += `Notas: ${ctx.notas_atleta}\n`;
    if (s.cardioStats) {
      const c = s.cardioStats;
      const cardio = Object.entries(c).filter(([, v]) => has(v)).map(([k, v]) => `${k}: ${fmt(v)}`);
      if (cardio.length) md += `Cardio: ${cardio.join(' | ')}\n`;
    }
    md += '\n';

    if (has(s.total_ejercicios) && !Array.isArray(s.ejercicios)) {
      md += `Ejercicios: ${s.total_ejercicios}\n\n`;
    }
    (s.ejercicios || []).forEach(ex => {
      md += `##### ${[ex.nombre_ejercicio, ex.grupo_muscular].filter(has).join(' — ')}\n`;
      if (!Array.isArray(ex.series) && has(ex.total_series)) {
        md += `Series: ${ex.total_series}${has(ex.volumen_ejercicio_kg) ? ` | Volumen: ${kg(ex.volumen_ejercicio_kg)}` : ''}\n`;
      }
      md += '\n';
      md += renderSeriesTable(ex.series, ctx.escala_esfuerzo);
    });
  });
  return md;
}

function renderPrs(prsData) {
  if (!prsData) return '';
  let md = `## Récords (PRs)\n`;
  const entries = Object.entries(prsData.prs || {});
  if (entries.length === 0) return md + 'Sin Récords Personales en esta selección.\n\n';
  md += '\n' + table([
    { title: 'Ejercicio', get: r => r.name },
    { title: 'Peso Máx', get: r => kg(r.pr.peso_max_kg) },
    { title: 'Origen Peso', get: r => r.pr.entrada_peso_max },
    { title: '1RM Est.', get: r => kg(r.pr['1rm_max_kg']) },
    { title: 'Origen 1RM', get: r => r.pr.entrada_1rm_max },
    { title: 'Última Vez', get: r => r.pr.ultima_vez }
  ], entries.map(([name, pr]) => ({ name, pr })));
  return md;
}

function renderProgression(progData) {
  if (!progData) return '';
  let md = `## Progresión por Ejercicio\n`;
  const entries = Object.entries(progData.progresion || {});
  if (entries.length === 0) return md + 'Sin datos de progresión en esta selección.\n\n';
  md += '\n';
  entries.forEach(([name, data]) => {
    md += `### ${name}${has(data.grupo_muscular) ? ` (${data.grupo_muscular})` : ''}\n`;
    if (has(data.total_sesiones_registradas)) md += `- Sesiones registradas: ${data.total_sesiones_registradas}\n`;
    const p = data.progreso || {};
    const sign = (v) => (v >= 0 ? '+' : '');
    if (has(p.variacion_peso_kg)) md += `- Variación Peso: ${kg(p.peso_inicial_kg)} → ${kg(p.peso_actual_kg)} (${sign(p.variacion_peso_kg)}${kg(p.variacion_peso_kg)})\n`;
    if (has(p.variacion_1rm_kg)) md += `- Variación 1RM: ${kg(p['1rm_inicial_kg'])} → ${kg(p['1rm_actual_kg'])} (${sign(p.variacion_1rm_kg)}${kg(p.variacion_1rm_kg)})\n`;
    md += '\n';
  });
  return md;
}

function renderAdherence(adh) {
  if (!adh) return '';
  let md = `## Adherencia y Asistencia\n`;
  if (has(adh.total_sesiones)) md += `- Total sesiones: ${adh.total_sesiones}\n`;
  if (has(adh.dias_activos)) md += `- Días activos: ${adh.dias_activos}\n`;
  if (has(adh.promedio_sesiones_semana)) md += `- Promedio semanal: ${fmt(adh.promedio_sesiones_semana)}${has(adh.objetivo_semanal_sesiones) ? ` / objetivo: ${adh.objetivo_semanal_sesiones}` : ''}\n`;
  if (has(adh.porcentaje_cumplimiento_objetivo)) md += `- Cumplimiento: ${fmt(adh.porcentaje_cumplimiento_objetivo)}%\n`;
  return md + '\n';
}

const SECTION_RENDERERS = {
  peso_corporal: renderWeight,
  entrenamientos: renderWorkouts,
  prs: renderPrs,
  progresion_ejercicio: renderProgression,
  adherencia_asistencia: renderAdherence
};

/**
 * Generic fallback for sections registered later (custom/extensible sections):
 * renders their keys as a bullet list, so adding a section never needs a renderer change.
 */
function renderGeneric(key, data) {
  if (data === null || data === undefined) return '';
  let md = `## ${key.replace(/_/g, ' ')}\n`;
  if (typeof data !== 'object') return md + `${fmt(data)}\n\n`;
  Object.entries(data).forEach(([k, v]) => {
    if (v === null || v === undefined || v === '') return;
    md += `- ${k}: ${typeof v === 'object' ? JSON.stringify(v) : fmt(v)}\n`;
  });
  return md + '\n';
}

export const markdownRenderer = {
  id: 'markdown',
  mimeType: 'text/markdown',
  extension: 'md',
  render(report, options = {}) {
    if (!report || !report.secciones) {
      return '# ZenithFit — Reporte\n\nNo hay datos para mostrar.';
    }
    const data = prepareReportForOutput(report, options);
    const { meta = {}, atleta, secciones } = data;
    const compact = !!meta.optimizedForAI;

    let md = `# ZenithFit — Reporte de Entrenamiento\n\n`;
    if (!compact) {
      const when = meta.generado_el ? new Date(meta.generado_el).toISOString() : '';
      md += `Generado: ${when} | Nivel: ${meta.detailLevel || 'full'}\n\n`;
    } else if (meta.detailLevel) {
      md += `Nivel: ${meta.detailLevel}\n\n`;
    }

    if (atleta && Object.keys(atleta).length > 0) {
      let block = '';
      if (has(atleta.weeklyTarget)) block += `- Objetivo semanal: ${atleta.weeklyTarget} sesiones\n`;
      if (atleta.notificationEnabled !== undefined) {
        block += `- Notificaciones: ${atleta.notificationEnabled ? `Activadas (${atleta.notificationTime || '18:00'})` : 'Desactivadas'}\n`;
      }
      if (block) md += `## Configuración del Atleta\n${block}\n`;
    }

    Object.entries(secciones).forEach(([key, value]) => {
      const fn = SECTION_RENDERERS[key];
      md += fn ? fn(value) : renderGeneric(key, value);
    });

    return md.replace(/\n{3,}/g, '\n\n').trimEnd() + '\n';
  }
};
