import { describe, test, expect } from 'vitest';
import {
  buildReport,
  createCompatibilityConfig,
  renderReport,
  renderReportToMarkdown,
  renderReportToJson,
  RendererRegistry,
  defaultRendererRegistry,
  roundForOutput
} from '../reportBuilder/index.js';

const workouts = [
  {
    id: 'w1',
    createdAt: new Date('2025-01-10T10:00:00Z'),
    notes: 'Sesión excelente',
    effortScale: 'RPE',
    exercises: [
      {
        name: 'Press Banco Plana',
        muscle: 'PECHO',
        type: 'Barra',
        sets: [
          { weight: '80.1', reps: '10', rpe: '8', setType: 'R' },
          {
            setKind: 'dropset', setType: 'F', weight: '100', reps: '5', rpe: '9',
            drops: [{ id: 'd1', weight: '80', reps: '6', rpe: '10' }]
          }
        ]
      }
    ]
  },
  {
    id: 'w2',
    createdAt: new Date('2025-01-12T10:00:00Z'),
    notes: '',
    exercises: [{ name: 'Sentadillas', muscle: 'PIERNAS', type: 'Barra', sets: [{ weight: '140.3', reps: '5', rpe: '', setType: 'R' }] }]
  }
];
const weightEntries = [
  { id: 'p1', date: '2025-01-01', weight: '75.0', note: '' },
  { id: 'p2', date: '2025-01-08', weight: '74.5', note: '' }
];
const onlyWeight = { sections: { peso_corporal: { enabled: true, range: { type: 'all' } } } };
const fullConfig = (extra = {}) => ({
  sections: {
    peso_corporal: { enabled: true, range: { type: 'all' } },
    entrenamientos: { enabled: true, range: { type: 'all' } },
    prs: { enabled: true, range: { type: 'all' } },
    progresion_ejercicio: { enabled: true, range: { type: 'all' } },
    adherencia_asistencia: { enabled: true, range: { type: 'all' } }
  },
  ...extra
});

describe('Report renderers', () => {
  test('1. Markdown y JSON salen del mismo modelo y listan las mismas secciones', () => {
    const report = buildReport({ workouts, weightEntries }, fullConfig());
    const json = JSON.parse(renderReportToJson(report));
    const md = renderReportToMarkdown(report);

    expect(Object.keys(json.secciones)).toEqual(report.meta.secciones_incluidas);
    expect(md).toContain('## Peso Corporal');
    expect(md).toContain('## Resumen de Entrenamientos');
    expect(md).toContain('## Récords (PRs)');
    expect(md).toContain('## Progresión por Ejercicio');
    expect(md).toContain('## Adherencia y Asistencia');
    expect(json.schemaVersion).toBe('zenith.report.v1');
  });

  test('2. Exportar solo peso no produce bloques de entrenamientos ni claves vacías', () => {
    const report = buildReport({ workouts, weightEntries }, onlyWeight);
    const md = renderReport(report, 'markdown');
    const json = JSON.parse(renderReport(report, 'json'));

    expect(md).toContain('## Peso Corporal');
    expect(md).not.toContain('Entrenamientos');
    expect(md).not.toContain('Récords');
    expect(Object.keys(json.secciones)).toEqual(['peso_corporal']);
    expect(json.meta.configuracion_aplicada).toBeUndefined();
    expect(json.configuracion_aplicada.peso_corporal).toBeDefined();
  });

  test('3. Sin artefactos de coma flotante en ningún formato', () => {
    const report = buildReport({ workouts, weightEntries }, fullConfig());
    report.secciones.entrenamientos.volumen_acumulado_kg = 30409.399999999998;
    const md = renderReportToMarkdown(report);
    const json = renderReportToJson(report);
    expect(md).toContain('30409.4kg');
    expect(md).not.toMatch(/\d\.\d{4,}/);
    expect(json).toContain('30409.4');
    expect(json).not.toMatch(/\d\.\d{5,}/);
    // El modelo fuente no se modifica
    expect(report.secciones.entrenamientos.volumen_acumulado_kg).toBe(30409.399999999998);
    expect(roundForOutput(6578.599999999999)).toBe(6578.6);
  });

  test('4. Markdown oculta columnas vacías y no emite tablas vacías', () => {
    const report = buildReport({ workouts, weightEntries }, fullConfig());
    const md = renderReportToMarkdown(report);
    expect(md).not.toContain('| Nota |'); // ninguna nota de peso
    expect(md).not.toMatch(/\|\s*\|\s*\|/);
    const emptyReport = buildReport({ workouts: [], weightEntries: [] }, fullConfig());
    expect(renderReportToMarkdown(emptyReport)).not.toContain('| Fecha |');
  });

  test('5. Los dropsets aparecen en Markdown y JSON', () => {
    const report = buildReport({ workouts, weightEntries }, fullConfig());
    expect(renderReportToMarkdown(report)).toContain('| 2.1 | drop |');
    const json = JSON.parse(renderReportToJson(report));
    const series = json.secciones.entrenamientos.sesiones_detalle[0].ejercicios[0].series;
    expect(series[1].drops).toHaveLength(1);
  });

  test('6. Modo IA: sin IDs, sin campos vacíos y sin metadatos repetidos', () => {
    const report = buildReport({ workouts, weightEntries }, fullConfig({ optimizedForAI: true }));
    const jsonText = renderReportToJson(report);
    const json = JSON.parse(jsonText);
    const session = json.secciones.entrenamientos.sesiones_detalle[0];

    expect(jsonText).not.toContain('id_sesion');
    expect(jsonText).not.toMatch(/"id":/);
    expect(jsonText).not.toContain('null');
    expect(jsonText).not.toContain('""');
    expect(jsonText).not.toContain('escala_esfuerzo": "RPE",\n            "1rm');
    expect(session.contexto.escala_esfuerzo).toBe('RPE');
    expect(JSON.stringify(session.ejercicios)).not.toContain('escala_esfuerzo');
    expect(json.atleta?.notificationTime).toBeUndefined();
    // Conserva notas, pesos, reps y dropsets
    expect(session.contexto.notas_atleta).toBe('Sesión excelente');
    expect(session.ejercicios[0].series[1].drops).toHaveLength(1);
  });

  test('7. Modo IA es determinista y puede conservar IDs si se piden', () => {
    const report = buildReport({ workouts, weightEntries }, fullConfig({ optimizedForAI: true }));
    expect(renderReportToJson(report)).toBe(renderReportToJson(report));
    expect(renderReportToJson(report, { includeIds: true })).toContain('id_sesion');
  });

  test('8. Esquema JSON estable (claves de primer nivel y de sección)', () => {
    const report = buildReport({ workouts, weightEntries }, fullConfig());
    const json = JSON.parse(renderReportToJson(report));
    expect(Object.keys(json)).toEqual(['schemaVersion', 'meta', 'configuracion_aplicada', 'atleta', 'secciones']);
    expect(Object.keys(json.secciones.peso_corporal)).toEqual(
      ['total_registros', 'primer_registro', 'ultimo_registro', 'peso_tendencial_7d_kg', 'historial']
    );
    expect(Object.keys(json.secciones.entrenamientos)).toEqual(
      ['total_sesiones', 'volumen_acumulado_kg', 'repeticiones_totales', 'rpe_promedio_global', 'sesiones_detalle']
    );
  });

  test('9. El preset de compatibilidad incluye todas las secciones a nivel completo', () => {
    const cfg = createCompatibilityConfig();
    const report = buildReport({ workouts, weightEntries }, cfg);
    expect(report.meta.secciones_incluidas).toEqual(
      ['peso_corporal', 'entrenamientos', 'prs', 'progresion_ejercicio', 'adherencia_asistencia']
    );
    expect(report.meta.detailLevel).toBe('full');
    expect(report.meta.optimizedForAI).toBe(false);
  });

  test('10. Añadir un renderer nuevo no requiere tocar la resolución de datos', () => {
    const registry = new RendererRegistry()
      .register({ id: 'csv', mimeType: 'text/csv', extension: 'csv', render: (r) => r.meta.secciones_incluidas.join(',') });
    const report = buildReport({ workouts, weightEntries }, onlyWeight);
    expect(renderReport(report, 'csv', {}, registry)).toBe('peso_corporal');
    expect(defaultRendererRegistry.getRegisteredIds()).toEqual(['markdown', 'json']);
    expect(() => renderReport(report, 'pdf')).toThrow(/Unknown report format/);
    expect(() => registry.register({ id: 'x' })).toThrow(/Invalid renderer/);
  });

  test('11. Secciones personalizadas se renderizan sin cambiar los renderers', () => {
    const report = buildReport({ workouts, weightEntries }, onlyWeight);
    report.secciones.custom_cardio = { status: 'ok', summary: 'Cardio extra' };
    const md = renderReportToMarkdown(report);
    expect(md).toContain('## custom cardio');
    expect(md).toContain('- summary: Cardio extra');
  });
});
