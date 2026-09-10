/**
 * ZenithFit Report Builder Core Engine
 */

import { SectionRegistry, defaultSectionRegistry } from './sectionRegistry.js';
import { filterByRange } from './rangeResolver.js';
import { filterWorkouts, filterExercises, filterSets } from './filterUtils.js';

export { SectionRegistry, defaultSectionRegistry, filterByRange, filterWorkouts, filterExercises, filterSets };

/**
 * Generates a default Report Builder configuration.
 */
export function createDefaultReportConfig(overrides = {}) {
  return {
    detailLevel: 'full', // 'summary' | 'analysis' | 'full' | 'custom'
    optimizedForAI: false,
    outputFormat: 'json', // 'json' | 'markdown' | 'csv' | 'pdf'
    athleteConfig: {
      weeklyTarget: 4,
      notificationEnabled: false,
      notificationTime: '18:00',
      notificationDays: [1, 2, 3, 4, 5, 6, 0]
    },
    sections: {
      peso_corporal: { enabled: true, range: { type: '30d' }, filters: {} },
      entrenamientos: { enabled: true, range: { type: 'all' }, filters: { onlyValidSets: true } },
      prs: { enabled: true, range: { type: 'all' }, filters: { onlyValidSets: true } },
      progresion_ejercicio: { enabled: true, range: { type: 'all' }, filters: { onlyValidSets: true } },
      adherencia_asistencia: { enabled: true, range: { type: '30d' }, filters: {} }
    },
    ...overrides
  };
}

/**
 * Main Report Builder entry point.
 * Resolves normalized intermediate report data based on config and raw datasets.
 *
 * @param {Object} rawData - Raw input data { workouts, weightEntries, customExercises, athleteConfig, ... }
 * @param {Object} reportConfig - Configuration object defining sections, ranges, filters, detail level, etc.
 * @param {SectionRegistry} registry - Optional SectionRegistry instance (defaults to defaultSectionRegistry)
 * @returns {Object} Normalized intermediate report model
 */
export function buildReport(rawData = {}, reportConfig = {}, registry = defaultSectionRegistry) {
  const config = createDefaultReportConfig(reportConfig);
  const {
    detailLevel,
    optimizedForAI,
    outputFormat,
    athleteConfig,
    sections = {}
  } = config;

  const mergedAthleteConfig = {
    ...athleteConfig,
    ...(rawData.athleteConfig || {})
  };

  const resolvedSections = {};

  const sectionKeysToProcess = Object.keys(sections).length > 0
    ? Object.keys(sections)
    : registry.getRegisteredKeys();

  sectionKeysToProcess.forEach(key => {
    const secConfig = sections[key];
    const isEnabled = secConfig ? secConfig.enabled !== false : true;

    if (!isEnabled) {
      // Disabled section: strictly excluded from intermediate model
      return;
    }

    if (registry.has(key)) {
      const sectionResult = registry.resolve(
        key,
        secConfig || {},
        { ...rawData, athleteConfig: mergedAthleteConfig },
        { detailLevel, optimizedForAI, outputFormat }
      );

      if (sectionResult !== null && sectionResult !== undefined) {
        resolvedSections[key] = sectionResult;
      }
    }
  });

  return {
    meta: {
      formato: 'Zenith_Report_Builder_V1',
      generado_el: new Date().toISOString(),
      detailLevel,
      optimizedForAI: !!optimizedForAI,
      outputFormat,
      secciones_incluidas: Object.keys(resolvedSections)
    },
    atleta: mergedAthleteConfig,
    secciones: resolvedSections
  };
}

/**
 * Renderizer: Renders Markdown from the normalized intermediate report model.
 * Does not query DB or recalculate business logic.
 */
export function renderReportToMarkdown(reportData) {
  if (!reportData || !reportData.secciones) {
    return '# ZenithFit — Reporte\n\nNo hay datos para mostrar.';
  }

  const { meta, atleta, secciones } = reportData;
  let md = `# ZenithFit — Reporte de Entrenamiento\n\n`;

  md += `Generado: ${new Date(meta.generado_el).toLocaleString()} | Nivel: ${meta.detailLevel || 'full'}\n\n`;

  if (atleta && Object.keys(atleta).length > 0) {
    md += `## Configuración del Atleta\n`;
    if (atleta.weeklyTarget) md += `- Objetivo semanal: ${atleta.weeklyTarget} sesiones\n`;
    if (atleta.notificationEnabled !== undefined) {
      md += `- Notificaciones: ${atleta.notificationEnabled ? `Activadas (${atleta.notificationTime || '18:00'})` : 'Desactivadas'}\n`;
    }
    md += `\n`;
  }

  // Peso corporal
  if (secciones.peso_corporal) {
    const pc = secciones.peso_corporal;
    md += `## Peso Corporal\n`;
    const pcLine = [`Registros: ${pc.total_registros}`];
    if (pc.primer_registro) pcLine.push(`Inicial: ${pc.primer_registro.peso_kg}kg (${pc.primer_registro.fecha})`);
    if (pc.ultimo_registro) pcLine.push(`Último: ${pc.ultimo_registro.peso_kg}kg (${pc.ultimo_registro.fecha})`);
    if (pc.peso_tendencial_7d_kg) pcLine.push(`Tendencial (7D): ${pc.peso_tendencial_7d_kg}kg`);
    md += pcLine.join(' | ') + `\n\n`;

    if (Array.isArray(pc.historial) && pc.historial.length > 0) {
      md += `| Fecha | Peso | Nota |\n| :--- | :--- | :--- |\n`;
      pc.historial.forEach(w => {
        md += `| ${w.fecha} | ${w.peso_kg}kg | ${w.nota || ''} |\n`;
      });
      md += `\n`;
    }
  }

  // Entrenamientos
  if (secciones.entrenamientos) {
    const ent = secciones.entrenamientos;
    md += `## Resumen de Entrenamientos\n`;
    md += `- Sesiones analizadas: ${ent.total_sesiones}\n`;
    md += `- Volumen acumulado: ${ent.volumen_acumulado_kg}kg\n`;
    md += `- Repeticiones totales: ${ent.repeticiones_totales}\n`;
    if (ent.rpe_promedio_global !== null) md += `- RPE promedio: ${ent.rpe_promedio_global}\n`;
    md += `\n`;

    if (Array.isArray(ent.sesiones_detalle) && ent.sesiones_detalle.length > 0) {
      md += `### Detalle de Sesiones\n\n`;
      ent.sesiones_detalle.forEach(s => {
        md += `#### ${s.fecha} — ${s.etiqueta_temporal}\n`;
        const ctxLine = [];
        if (s.contexto.duracion_minutos != null) ctxLine.push(`Duración: ${s.contexto.duracion_minutos} min`);
        ctxLine.push(`Volumen: ${s.contexto.volumen_sesion_kg}kg`);
        if (s.contexto.rpe_promedio_sesion != null) ctxLine.push(`RPE Medio: ${s.contexto.rpe_promedio_sesion}`);
        md += ctxLine.join(' | ') + `\n`;
        if (s.contexto.notas_atleta) md += `Notas: ${s.contexto.notas_atleta}\n`;
        md += `\n`;

        if (Array.isArray(s.ejercicios)) {
          s.ejercicios.forEach(ex => {
            md += `##### ${ex.nombre_ejercicio} — ${ex.grupo_muscular}\n`;
            if (Array.isArray(ex.series) && ex.series.length > 0) {
              md += `| # | Tipo | Peso | Reps | Esfuerzo | 1RM Est. |\n| :--- | :--- | :--- | :--- | :--- | :--- |\n`;
              ex.series.forEach((ser, i) => {
                const valEsfuerzo = ser.esfuerzo != null ? `${ser.esfuerzo} (${ser.escala_esfuerzo || 'RPE'})` : '-';
                md += `| ${i + 1} | ${ser.tipo_serie} | ${ser.peso_kg}kg | ${ser.repeticiones_completadas} | ${valEsfuerzo} | ${ser["1rm_estimado_kg"] ?? ''}${ser["1rm_estimado_kg"] != null ? 'kg' : ''} |\n`;
              });
              md += `\n`;
            }
          });
        }
      });
    }
  }

  // PRs
  if (secciones.prs) {
    const prsData = secciones.prs;
    md += `## Récords (PRs)\n`;
    if (prsData.prs && Object.keys(prsData.prs).length > 0) {
      md += `| Ejercicio | Peso Máx | Origen Peso | 1RM Est. | Origen 1RM | Última Vez |\n| :--- | :--- | :--- | :--- | :--- | :--- |\n`;
      Object.entries(prsData.prs).forEach(([name, pr]) => {
        md += `| ${name} | ${pr.peso_max_kg}kg | ${pr.entrada_peso_max || 'Principal'} | ${pr["1rm_max_kg"]}kg | ${pr.entrada_1rm_max || 'Principal'} | ${pr.ultima_vez || '-'} |\n`;
      });
      md += `\n`;
    } else {
      md += `Sin Récords Personales en esta selección.\n\n`;
    }
  }

  // Progresión por Ejercicio
  if (secciones.progresion_ejercicio) {
    const progData = secciones.progresion_ejercicio;
    md += `## Progresión por Ejercicio\n`;
    if (progData.progresion && Object.keys(progData.progresion).length > 0) {
      Object.entries(progData.progresion).forEach(([name, data]) => {
        md += `### ${name} (${data.grupo_muscular})\n`;
        md += `- Sesiones registradas: ${data.total_sesiones_registradas}\n`;
        if (data.progreso.variacion_peso_kg !== null) {
          md += `- Variación Peso: ${data.progreso.peso_inicial_kg}kg → ${data.progreso.peso_actual_kg}kg (${data.progreso.variacion_peso_kg >= 0 ? '+' : ''}${data.progreso.variacion_peso_kg}kg)\n`;
        }
        if (data.progreso.variacion_1rm_kg !== null) {
          md += `- Variación 1RM: ${data.progreso["1rm_inicial_kg"]}kg → ${data.progreso["1rm_actual_kg"]}kg (${data.progreso.variacion_1rm_kg >= 0 ? '+' : ''}${data.progreso.variacion_1rm_kg}kg)\n`;
        }
        md += `\n`;
      });
    }
  }

  // Adherencia y Asistencia
  if (secciones.adherencia_asistencia) {
    const adh = secciones.adherencia_asistencia;
    md += `## Adherencia y Asistencia\n`;
    md += `- Total sesiones: ${adh.total_sesiones}\n`;
    md += `- Días activos: ${adh.dias_activos}\n`;
    md += `- Promedio semanal: ${adh.promedio_sesiones_semana} / objetivo: ${adh.objetivo_semanal_sesiones}\n`;
    md += `- Cumplimiento: ${adh.porcentaje_cumplimiento_objetivo}%\n\n`;
  }

  return md;
}
