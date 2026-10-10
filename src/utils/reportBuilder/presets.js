/**
 * Report Builder presets, validation and UI-facing helpers (pure, no React).
 */

export const SECTION_META = {
  peso_corporal: { label: 'Peso', defaultRange: '30d' },
  entrenamientos: { label: 'Entrenamientos', defaultRange: 'lastN' },
  prs: { label: 'Récords (PRs)', defaultRange: '90d' },
  progresion_ejercicio: { label: 'Progresión por ejercicio', defaultRange: 'all' },
  adherencia_asistencia: { label: 'Adherencia', defaultRange: '30d' }
};

export const SECTION_ORDER = Object.keys(SECTION_META);

export const RANGE_OPTIONS = [
  { value: '7d', label: '7 días' },
  { value: '30d', label: '30 días' },
  { value: '90d', label: '90 días' },
  { value: 'this_week', label: 'Esta semana' },
  { value: 'last_week', label: 'Semana pasada' },
  { value: 'this_month', label: 'Este mes' },
  { value: 'last_month', label: 'Mes pasado' },
  { value: 'lastN', label: 'Últimos N' },
  { value: 'custom', label: 'Personalizado' },
  { value: 'all', label: 'Todo' }
];

export const DETAIL_LEVELS = [
  { value: 'summary', label: 'Resumen' },
  { value: 'analysis', label: 'Análisis' },
  { value: 'full', label: 'Completo' },
  { value: 'custom', label: 'Personalizado' }
];

export const FORMAT_OPTIONS = [
  { value: 'markdown', label: 'Markdown' },
  { value: 'json', label: 'JSON' }
];

export const MAX_LAST_N = 365;

const range = (type, extra = {}) => ({ type, ...extra });

function sectionsConfig(overrides = {}) {
  const base = {
    peso_corporal: { enabled: false, range: range('30d'), filters: {} },
    entrenamientos: { enabled: false, range: range('lastN', { count: '5' }), filters: { onlyValidSets: true } },
    prs: { enabled: false, range: range('90d'), filters: { onlyValidSets: true } },
    progresion_ejercicio: { enabled: false, range: range('all'), filters: { onlyValidSets: true } },
    adherencia_asistencia: { enabled: false, range: range('30d'), filters: {} }
  };
  const merged = {};
  for (const key of SECTION_ORDER) merged[key] = { ...base[key], ...(overrides[key] || {}) };
  return merged;
}

/** A blank config: nothing enabled, sensible defaults for every section. */
export function createBlankConfig(overrides = {}) {
  return {
    detailLevel: 'analysis',
    optimizedForAI: false,
    outputFormat: 'markdown',
    sections: sectionsConfig(),
    ...overrides
  };
}

export const DEFAULT_PRESETS = [
  {
    id: 'builtin:chatgpt-weekly',
    name: 'ChatGPT — seguimiento semanal',
    builtin: true,
    config: createBlankConfig({
      detailLevel: 'analysis',
      optimizedForAI: true,
      outputFormat: 'markdown',
      sections: sectionsConfig({
        peso_corporal: { enabled: true, range: range('30d') },
        entrenamientos: { enabled: true, range: range('this_week') },
        prs: { enabled: true, range: range('90d') },
        adherencia_asistencia: { enabled: true, range: range('30d') }
      })
    })
  },
  {
    id: 'builtin:only-weight',
    name: 'Solo peso',
    builtin: true,
    config: createBlankConfig({
      detailLevel: 'full',
      sections: sectionsConfig({ peso_corporal: { enabled: true, range: range('90d') } })
    })
  },
  {
    id: 'builtin:last-workouts',
    name: 'Últimos entrenamientos',
    builtin: true,
    config: createBlankConfig({
      detailLevel: 'full',
      sections: sectionsConfig({ entrenamientos: { enabled: true, range: range('lastN', { count: '5' }) } })
    })
  },
  {
    id: 'builtin:progression',
    name: 'Progresión de ejercicios',
    builtin: true,
    config: createBlankConfig({
      detailLevel: 'analysis',
      optimizedForAI: true,
      sections: sectionsConfig({
        progresion_ejercicio: { enabled: true, range: range('all') },
        prs: { enabled: true, range: range('all') }
      })
    })
  },
  {
    id: 'builtin:full-backup',
    name: 'Backup completo',
    builtin: true,
    config: createBlankConfig({
      detailLevel: 'full',
      outputFormat: 'json',
      sections: sectionsConfig(Object.fromEntries(SECTION_ORDER.map(k => [k, {
        enabled: true,
        range: range('all'),
        filters: {}
      }])))
    })
  }
];

export const PRESET_STORAGE_KEY = 'zenith_report_presets_v1';

const clone = (value) => JSON.parse(JSON.stringify(value));

/** Detail levels simplify configuration: they set the global detail of the report. */
export function applyDetailLevel(config, level) {
  const next = clone(config);
  next.detailLevel = level;
  if (level !== 'custom') {
    for (const key of Object.keys(next.sections)) delete next.sections[key].detailLevel;
  }
  return next;
}

export function setSectionEnabled(config, key, enabled) {
  const next = clone(config);
  next.sections[key] = { ...next.sections[key], enabled };
  return next;
}

export function setSectionRange(config, key, rangePatch) {
  const next = clone(config);
  const current = next.sections[key].range || { type: 'all' };
  const merged = { ...current, ...rangePatch };
  if (merged.type !== 'lastN') delete merged.count;
  if (merged.type !== 'custom') {
    delete merged.startDate;
    delete merged.endDate;
  }
  if (merged.type === 'lastN' && merged.count === undefined) merged.count = '5';
  next.sections[key].range = merged;
  return next;
}

export function setSectionFilters(config, key, filtersPatch) {
  const next = clone(config);
  next.sections[key].filters = { ...(next.sections[key].filters || {}), ...filtersPatch };
  return next;
}

/** Human readable summary of a section range (shown under each section). */
export function describeRange(rangeConfig) {
  const r = rangeConfig || { type: 'all' };
  const found = RANGE_OPTIONS.find(o => o.value === r.type);
  if (r.type === 'lastN') {
    const n = String(r.count ?? '').trim();
    return n ? `Últimos ${n}` : 'Últimos N (indica un número)';
  }
  if (r.type === 'custom') {
    return r.startDate || r.endDate ? `${r.startDate || '…'} → ${r.endDate || '…'}` : 'Rango personalizado (indica fechas)';
  }
  return found ? found.label : 'Todo';
}

const DATE_ID = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Returns the list of problems with a config (empty array = valid).
 * Each issue: { path, message }
 */
export function validateReportConfig(config) {
  const issues = [];
  if (!config || typeof config !== 'object' || !config.sections) {
    return [{ path: 'config', message: 'Configuración inválida.' }];
  }
  const enabled = SECTION_ORDER.filter(k => config.sections[k]?.enabled);
  if (enabled.length === 0) {
    issues.push({ path: 'sections', message: 'Activa al menos una sección para exportar.' });
  }
  if (!DETAIL_LEVELS.some(d => d.value === config.detailLevel)) {
    issues.push({ path: 'detailLevel', message: 'Nivel de detalle no válido.' });
  }
  if (!FORMAT_OPTIONS.some(f => f.value === config.outputFormat)) {
    issues.push({ path: 'outputFormat', message: 'Formato no válido.' });
  }
  for (const key of enabled) {
    const label = SECTION_META[key].label;
    const r = config.sections[key].range || { type: 'all' };
    if (!RANGE_OPTIONS.some(o => o.value === r.type)) {
      issues.push({ path: `${key}.range`, message: `${label}: rango no válido.` });
    } else if (r.type === 'lastN') {
      const raw = String(r.count ?? '').trim();
      const n = Number(raw);
      if (!raw || !Number.isInteger(n) || n < 1 || n > MAX_LAST_N) {
        issues.push({ path: `${key}.range.count`, message: `${label}: indica un número entero entre 1 y ${MAX_LAST_N}.` });
      }
    } else if (r.type === 'custom') {
      if (!r.startDate || !r.endDate || !DATE_ID.test(r.startDate) || !DATE_ID.test(r.endDate)) {
        issues.push({ path: `${key}.range.dates`, message: `${label}: indica fecha de inicio y de fin.` });
      } else if (r.startDate > r.endDate) {
        issues.push({ path: `${key}.range.dates`, message: `${label}: la fecha de inicio es posterior a la de fin.` });
      }
    }
  }
  return issues;
}

/** Normalizes the UI config (string counts, etc.) into what buildReport expects. */
export function toBuilderConfig(config) {
  const next = clone(config);
  for (const key of Object.keys(next.sections)) {
    const r = next.sections[key].range;
    if (r && r.type === 'lastN') r.count = Number(r.count);
  }
  return next;
}

/** Counts shown in the preview, taken from the already built report model. */
export function summarizeReport(report) {
  const s = report?.secciones || {};
  const sessions = s.entrenamientos?.sesiones_detalle || [];
  const exercises = new Set();
  sessions.forEach(x => (x.ejercicios || []).forEach(e => e.nombre_ejercicio && exercises.add(e.nombre_ejercicio)));
  Object.keys(s.progresion_ejercicio?.progresion || {}).forEach(n => exercises.add(n));
  const empties = [];
  if (s.peso_corporal && !s.peso_corporal.total_registros) empties.push('peso_corporal');
  if (s.entrenamientos && !s.entrenamientos.total_sesiones) empties.push('entrenamientos');
  if (s.prs && !s.prs.total_prs_identificados) empties.push('prs');
  if (s.progresion_ejercicio && !s.progresion_ejercicio.total_ejercicios_analizados) empties.push('progresion_ejercicio');
  if (s.adherencia_asistencia && !s.adherencia_asistencia.total_sesiones) empties.push('adherencia_asistencia');
  return {
    sections: report?.meta?.secciones_incluidas || [],
    weightEntries: s.peso_corporal?.total_registros ?? 0,
    workouts: s.entrenamientos?.total_sesiones ?? 0,
    exercises: exercises.size,
    emptySections: empties
  };
}

export function estimateSize(text) {
  const chars = typeof text === 'string' ? text.length : 0;
  return { chars, approxTokens: Math.ceil(chars / 4) };
}

/* ───────────────────────── preset storage (CRUD) ───────────────────────── */

const emptyStore = () => ({ presets: [], hiddenBuiltins: [] });

export function loadPresetStore(storage) {
  try {
    const raw = storage?.getItem(PRESET_STORAGE_KEY);
    if (!raw) return emptyStore();
    const parsed = JSON.parse(raw);
    return {
      presets: Array.isArray(parsed.presets) ? parsed.presets.filter(p => p && p.id && p.name && p.config) : [],
      hiddenBuiltins: Array.isArray(parsed.hiddenBuiltins) ? parsed.hiddenBuiltins : []
    };
  } catch {
    return emptyStore();
  }
}

export function persistPresetStore(storage, store) {
  try {
    storage?.setItem(PRESET_STORAGE_KEY, JSON.stringify(store));
    return true;
  } catch {
    return false;
  }
}

/** Built-in presets (not hidden) followed by the user's own presets. */
export function listPresets(store) {
  const visible = DEFAULT_PRESETS.filter(p => !store.hiddenBuiltins.includes(p.id));
  return [...visible, ...store.presets];
}

const normName = (name) => String(name || '').trim().replace(/\s+/g, ' ');

function nameTaken(store, name, exceptId) {
  const n = normName(name).toLowerCase();
  return listPresets(store).some(p => p.id !== exceptId && p.name.toLowerCase() === n);
}

function newId() {
  return `user:${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

/** Each op returns { store, error? }. */
export function savePreset(store, name, config) {
  const clean = normName(name);
  if (!clean) return { store, error: 'Escribe un nombre para el preset.' };
  if (clean.length > 60) return { store, error: 'El nombre es demasiado largo (máx. 60 caracteres).' };
  const existing = store.presets.find(p => p.name.toLowerCase() === clean.toLowerCase());
  if (!existing && nameTaken(store, clean)) {
    return { store, error: 'Ya existe un preset predefinido con ese nombre.' };
  }
  const entry = { id: existing?.id || newId(), name: clean, builtin: false, config: clone(config) };
  const presets = existing ? store.presets.map(p => (p.id === existing.id ? entry : p)) : [...store.presets, entry];
  return { store: { ...store, presets }, preset: entry };
}

export function renamePreset(store, id, name) {
  const clean = normName(name);
  const target = store.presets.find(p => p.id === id);
  if (!target) return { store, error: 'Solo se pueden renombrar tus propios presets.' };
  if (!clean) return { store, error: 'Escribe un nombre para el preset.' };
  if (nameTaken(store, clean, id)) return { store, error: 'Ya existe un preset con ese nombre.' };
  return { store: { ...store, presets: store.presets.map(p => (p.id === id ? { ...p, name: clean } : p)) } };
}

export function duplicatePreset(store, id) {
  const source = listPresets(store).find(p => p.id === id);
  if (!source) return { store, error: 'Preset no encontrado.' };
  let name = `${source.name} (copia)`;
  for (let i = 2; nameTaken(store, name); i++) name = `${source.name} (copia ${i})`;
  const entry = { id: newId(), name, builtin: false, config: clone(source.config) };
  return { store: { ...store, presets: [...store.presets, entry] }, preset: entry };
}

export function deletePreset(store, id) {
  if (id.startsWith('builtin:')) {
    return { store: { ...store, hiddenBuiltins: [...new Set([...store.hiddenBuiltins, id])] } };
  }
  return { store: { ...store, presets: store.presets.filter(p => p.id !== id) } };
}

/** Brings back every hidden built-in preset (user presets are untouched). */
export function restoreDefaultPresets(store) {
  return { store: { ...store, hiddenBuiltins: [] } };
}
