import { prepareReportForOutput } from './presentation.js';

export const JSON_SCHEMA_VERSION = 'zenith.report.v1';

/**
 * JSON renderer. Output shape (stable):
 * {
 *   schemaVersion, meta, configuracion_aplicada?, atleta?, secciones
 * }
 * Disabled sections never appear. Numbers are rounded for output (2 decimals).
 */
export const jsonRenderer = {
  id: 'json',
  mimeType: 'application/json',
  extension: 'json',
  render(report, options = {}) {
    const data = prepareReportForOutput(report, options);
    const { meta = {}, atleta, secciones } = data;
    const { configuracion_aplicada: applied, ...metaRest } = meta;

    const out = {
      schemaVersion: JSON_SCHEMA_VERSION,
      meta: metaRest,
      ...(applied ? { configuracion_aplicada: applied } : {}),
      ...(atleta ? { atleta } : {}),
      secciones
    };
    return JSON.stringify(out, null, options.pretty === false ? 0 : 2);
  }
};
