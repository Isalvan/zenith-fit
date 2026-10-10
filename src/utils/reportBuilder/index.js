/**
 * ZenithFit Report Builder Core Engine
 */

import { SectionRegistry, defaultSectionRegistry } from './sectionRegistry.js';
import { filterByRange } from './rangeResolver.js';
import { filterWorkouts, filterExercises, filterSets } from './filterUtils.js';
import { markdownRenderer, jsonRenderer } from './renderers/index.js';

export { RendererRegistry, defaultRendererRegistry, renderReport, markdownRenderer, jsonRenderer, prepareReportForOutput, roundForOutput } from './renderers/index.js';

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
      secciones_incluidas: Object.keys(resolvedSections),
      configuracion_aplicada: Object.fromEntries(
        Object.keys(resolvedSections).map(key => [key, {
          range: sections[key]?.range ?? null,
          filters: sections[key]?.filters ?? {}
        }])
      )
    },
    atleta: mergedAthleteConfig,
    secciones: resolvedSections
  };
}

/**
 * Renders Markdown from the normalized intermediate report model.
 * Kept for backwards compatibility; delegates to the shared renderer registry.
 * Does not query DB or recalculate business logic.
 */
export function renderReportToMarkdown(reportData, options = {}) {
  return markdownRenderer.render(reportData, options);
}

/**
 * Renders the report as JSON text from the same intermediate model.
 */
export function renderReportToJson(reportData, options = {}) {
  return jsonRenderer.render(reportData, options);
}

/**
 * Compatibility preset: equivalent to the previous all-in-one export
 * (every section, full detail, not optimized for AI).
 */
export function createCompatibilityConfig(overrides = {}) {
  return createDefaultReportConfig({
    detailLevel: 'full',
    optimizedForAI: false,
    outputFormat: 'markdown',
    sections: {
      peso_corporal: { enabled: true, range: { type: 'all' }, filters: {} },
      entrenamientos: { enabled: true, range: { type: 'all' }, filters: {} },
      prs: { enabled: true, range: { type: 'all' }, filters: {} },
      progresion_ejercicio: { enabled: true, range: { type: 'all' }, filters: {} },
      adherencia_asistencia: { enabled: true, range: { type: 'all' }, filters: {} }
    },
    ...overrides
  });
}
