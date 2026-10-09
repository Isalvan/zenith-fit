/**
 * Section Registry for Report Builder.
 * Allows explicit registration and dynamic resolution of report sections
 * without modifying the core builder logic.
 */

import { resolveWeightSection } from './sections/weightSection.js';
import { resolveWorkoutsSection } from './sections/workoutsSection.js';
import { resolvePrsSection } from './sections/prsSection.js';
import { resolveProgressionSection } from './sections/progressionSection.js';
import { resolveAdherenceSection } from './sections/adherenceSection.js';

export class SectionRegistry {
  constructor() {
    this.registry = new Map();
  }

  /**
   * Registers a section handler.
   * @param {string} key - Section identifier (e.g. 'peso_corporal', 'entrenamientos')
   * @param {Function} resolver - Function (sectionConfig, rawData, globalConfig) => sectionResult
   * @param {Object} metadata - Optional metadata (title, description, defaultEnabled)
   */
  register(key, resolver, metadata = {}) {
    if (typeof resolver !== 'function') {
      throw new TypeError(`Resolver for section "${key}" must be a function.`);
    }
    this.registry.set(key, { resolver, metadata });
  }

  /**
   * Returns the section registration info.
   */
  get(key) {
    return this.registry.get(key) || null;
  }

  /**
   * Checks if a section key is registered.
   */
  has(key) {
    return this.registry.has(key);
  }

  /**
   * Returns all registered section keys.
   */
  getRegisteredKeys() {
    return Array.from(this.registry.keys());
  }

  /**
   * Resolves a section by key.
   */
  resolve(key, sectionConfig, rawData, globalConfig) {
    const entry = this.get(key);
    if (!entry) return null;
    return entry.resolver(sectionConfig, rawData, globalConfig);
  }
}

export const defaultSectionRegistry = new SectionRegistry();

// Register initial default sections
defaultSectionRegistry.register('peso_corporal', resolveWeightSection, {
  title: 'Peso Corporal',
  description: 'Historial y tendencia de peso corporal'
});

defaultSectionRegistry.register('entrenamientos', resolveWorkoutsSection, {
  title: 'Entrenamientos',
  description: 'Detalle y resumen de sesiones de entrenamiento'
});

defaultSectionRegistry.register('prs', resolvePrsSection, {
  title: 'PRs (Récords Personales)',
  description: 'Máximos históricos y RMs por ejercicio'
});

defaultSectionRegistry.register('progresion_ejercicio', resolveProgressionSection, {
  title: 'Progresión por Ejercicio',
  description: 'Evolución temporal de carga y volumen por ejercicio'
});

defaultSectionRegistry.register('adherencia_asistencia', resolveAdherenceSection, {
  title: 'Adherencia y Asistencia',
  description: 'Frecuencia, días activos y porcentaje de cumplimiento'
});
