import { describe, test, expect } from 'vitest';
import {
  DEFAULT_PRESETS, createBlankConfig, applyDetailLevel, setSectionEnabled, setSectionRange,
  validateReportConfig, toBuilderConfig, describeRange, summarizeReport, estimateSize,
  loadPresetStore, persistPresetStore, listPresets, savePreset, renamePreset, duplicatePreset,
  deletePreset, restoreDefaultPresets, PRESET_STORAGE_KEY
} from '../reportBuilder/presets.js';
import { buildReport, renderReport } from '../reportBuilder/index.js';

const memoryStorage = () => {
  const data = new Map();
  return { getItem: k => (data.has(k) ? data.get(k) : null), setItem: (k, v) => data.set(k, v) };
};

describe('Report Builder presets and validation', () => {
  test('1. Existen los 5 presets iniciales y todos son válidos y generan un reporte', () => {
    expect(DEFAULT_PRESETS.map(p => p.name)).toEqual([
      'ChatGPT — seguimiento semanal', 'Solo peso', 'Últimos entrenamientos', 'Progresión de ejercicios', 'Backup completo'
    ]);
    for (const p of DEFAULT_PRESETS) {
      expect(validateReportConfig(p.config)).toEqual([]);
      const report = buildReport({ workouts: [], weightEntries: [] }, toBuilderConfig(p.config));
      expect(() => renderReport(report, p.config.outputFormat)).not.toThrow();
    }
  });

  test('2. Se puede crear un reporte solo de peso y rangos distintos por sección', () => {
    let cfg = createBlankConfig();
    expect(validateReportConfig(cfg).map(i => i.path)).toContain('sections');
    cfg = setSectionEnabled(cfg, 'peso_corporal', true);
    cfg = setSectionRange(cfg, 'peso_corporal', { type: '7d' });
    cfg = setSectionEnabled(cfg, 'entrenamientos', true);
    cfg = setSectionRange(cfg, 'entrenamientos', { type: 'lastN', count: '3' });
    expect(validateReportConfig(cfg)).toEqual([]);

    const today = new Date();
    const old = new Date(today.getTime() - 20 * 86400000);
    const iso = d => d.toISOString().slice(0, 10);
    const report = buildReport({
      weightEntries: [{ date: iso(today), weight: '80' }, { date: iso(old), weight: '81' }],
      workouts: [1, 2, 3, 4, 5].map(i => ({ id: `w${i}`, createdAt: new Date(today.getTime() - i * 86400000), exercises: [{ name: 'PRESS BANCA', muscle: 'PECHO', sets: [{ weight: '60', reps: '8' }] }] }))
    }, toBuilderConfig(cfg));
    const s = summarizeReport(report);
    expect(s.weightEntries).toBe(1);
    expect(s.workouts).toBe(3);
    expect(report.secciones.adherencia_asistencia).toBeUndefined();
  });

  test('3. "Últimos N" permite vaciarse mientras se edita pero se marca inválido', () => {
    let cfg = setSectionEnabled(createBlankConfig(), 'entrenamientos', true);
    cfg = setSectionRange(cfg, 'entrenamientos', { type: 'lastN', count: '' });
    expect(describeRange(cfg.sections.entrenamientos.range)).toMatch(/indica un número/);
    expect(validateReportConfig(cfg)[0].path).toBe('entrenamientos.range.count');
    for (const bad of ['0', '-2', '1.5', 'abc', '9999']) {
      cfg = setSectionRange(cfg, 'entrenamientos', { count: bad });
      expect(validateReportConfig(cfg)).toHaveLength(1);
    }
    cfg = setSectionRange(cfg, 'entrenamientos', { count: '12' });
    expect(validateReportConfig(cfg)).toEqual([]);
    expect(toBuilderConfig(cfg).sections.entrenamientos.range.count).toBe(12);
  });

  test('4. Rango personalizado: fechas obligatorias y orden correcto', () => {
    let cfg = setSectionEnabled(createBlankConfig(), 'peso_corporal', true);
    cfg = setSectionRange(cfg, 'peso_corporal', { type: 'custom' });
    expect(validateReportConfig(cfg)).toHaveLength(1);
    cfg = setSectionRange(cfg, 'peso_corporal', { startDate: '2026-02-01', endDate: '2026-01-01' });
    expect(validateReportConfig(cfg)[0].message).toMatch(/posterior/);
    cfg = setSectionRange(cfg, 'peso_corporal', { endDate: '2026-03-01' });
    expect(validateReportConfig(cfg)).toEqual([]);
    expect(describeRange(cfg.sections.peso_corporal.range)).toBe('2026-02-01 → 2026-03-01');
  });

  test('5. Los niveles de detalle simplifican y "personalizado" conserva el detalle por sección', () => {
    let cfg = setSectionEnabled(createBlankConfig(), 'entrenamientos', true);
    cfg = applyDetailLevel(cfg, 'custom');
    cfg.sections.entrenamientos.detailLevel = 'summary';
    expect(applyDetailLevel(cfg, 'custom').sections.entrenamientos.detailLevel).toBe('summary');
    const simple = applyDetailLevel(cfg, 'full');
    expect(simple.detailLevel).toBe('full');
    expect(simple.sections.entrenamientos.detailLevel).toBeUndefined();
  });

  test('6. CRUD de presets: guardar, cargar, renombrar, duplicar, eliminar y restaurar', () => {
    const storage = memoryStorage();
    let store = loadPresetStore(storage);
    expect(listPresets(store)).toHaveLength(5);

    const cfg = setSectionEnabled(createBlankConfig(), 'peso_corporal', true);
    let res = savePreset(store, '  Mi   preset ', cfg);
    expect(res.error).toBeUndefined();
    store = res.store;
    expect(persistPresetStore(storage, store)).toBe(true);
    expect(JSON.parse(storage.getItem(PRESET_STORAGE_KEY)).presets[0].name).toBe('Mi preset');
    expect(loadPresetStore(storage).presets).toHaveLength(1);

    // Guardar con el mismo nombre actualiza, no duplica
    store = savePreset(store, 'mi PRESET', setSectionEnabled(cfg, 'prs', true)).store;
    expect(store.presets).toHaveLength(1);
    expect(store.presets[0].config.sections.prs.enabled).toBe(true);

    expect(savePreset(store, 'Solo peso', cfg).error).toMatch(/predefinido/);
    expect(savePreset(store, '   ', cfg).error).toBeDefined();

    const id = store.presets[0].id;
    store = renamePreset(store, id, 'Renombrado').store;
    expect(store.presets[0].name).toBe('Renombrado');
    expect(renamePreset(store, 'builtin:only-weight', 'x').error).toBeDefined();

    const dup = duplicatePreset(store, 'builtin:only-weight');
    store = dup.store;
    expect(dup.preset.name).toBe('Solo peso (copia)');
    store = duplicatePreset(store, 'builtin:only-weight').store;
    expect(store.presets.map(p => p.name)).toContain('Solo peso (copia 2)');

    store = deletePreset(store, id).store;
    expect(store.presets.find(p => p.id === id)).toBeUndefined();

    store = deletePreset(store, 'builtin:only-weight').store;
    expect(listPresets(store).find(p => p.id === 'builtin:only-weight')).toBeUndefined();
    store = restoreDefaultPresets(store).store;
    expect(listPresets(store).find(p => p.id === 'builtin:only-weight')).toBeDefined();
    expect(store.presets.length).toBeGreaterThan(0); // restaurar no borra los del usuario
  });

  test('7. Un almacenamiento corrupto no rompe la carga', () => {
    const storage = memoryStorage();
    storage.setItem(PRESET_STORAGE_KEY, '{no json');
    expect(listPresets(loadPresetStore(storage))).toHaveLength(5);
  });

  test('8. La vista previa señala secciones vacías y estima el tamaño', () => {
    const cfg = setSectionEnabled(createBlankConfig(), 'peso_corporal', true);
    const report = buildReport({ weightEntries: [], workouts: [] }, toBuilderConfig(cfg));
    expect(summarizeReport(report).emptySections).toEqual(['peso_corporal']);
    expect(estimateSize('a'.repeat(400))).toEqual({ chars: 400, approxTokens: 100 });
    expect(estimateSize(null)).toEqual({ chars: 0, approxTokens: 0 });
  });
});
