/**
 * Renderer contract
 * -----------------
 * A renderer turns the intermediate report model (output of buildReport) into a string:
 *
 *   {
 *     id: 'json',                  // unique format id
 *     mimeType: 'application/json',
 *     extension: 'json',
 *     render(report, options) => string
 *   }
 *
 * Renderers MUST NOT query Firestore nor recompute metrics; they only format the model.
 * To add CSV/PDF later: implement the object above and call registry.register(renderer).
 */
import { jsonRenderer } from './jsonRenderer.js';
import { markdownRenderer } from './markdownRenderer.js';

export class RendererRegistry {
  constructor() {
    this.renderers = new Map();
  }

  register(renderer) {
    if (!renderer || typeof renderer.id !== 'string' || typeof renderer.render !== 'function') {
      throw new Error('Invalid renderer: needs a string id and a render(report, options) function.');
    }
    this.renderers.set(renderer.id, renderer);
    return this;
  }

  has(id) {
    return this.renderers.has(id);
  }

  get(id) {
    const renderer = this.renderers.get(id);
    if (!renderer) throw new Error(`Unknown report format: ${id}`);
    return renderer;
  }

  getRegisteredIds() {
    return [...this.renderers.keys()];
  }
}

export const defaultRendererRegistry = new RendererRegistry()
  .register(markdownRenderer)
  .register(jsonRenderer);

/**
 * Renders a report in the requested format (defaults to report.meta.outputFormat).
 */
export function renderReport(report, format, options = {}, registry = defaultRendererRegistry) {
  const id = format || report?.meta?.outputFormat || 'json';
  return registry.get(id).render(report, options);
}

export { jsonRenderer, markdownRenderer };
export { prepareReportForOutput, roundForOutput } from './presentation.js';
