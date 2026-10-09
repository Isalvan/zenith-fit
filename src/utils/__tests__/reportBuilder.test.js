import { describe, test, expect } from 'vitest';
import {
  buildReport,
  createDefaultReportConfig,
  SectionRegistry,
  renderReportToMarkdown
} from '../reportBuilder/index.js';

describe('Report Builder Core', () => {
  const mockWorkouts = [
    {
      id: 'w1',
      createdAt: new Date('2025-01-10T10:00:00Z'),
      notes: 'Sesión excelente',
      exercises: [
        {
          name: 'Press Banco Plana',
          muscle: 'PECHO',
          type: 'Barra',
          sets: [
            { weight: '80', reps: '10', rpe: '8', setType: 'R' },
            { weight: '100', reps: '5', rpe: '9', setType: 'R' }
          ]
        },
        {
          name: 'Remo con Barra',
          muscle: 'ESPALDA',
          type: 'Barra',
          sets: [
            { weight: '', reps: '', rpe: '', setType: 'R' }, // Empty/invalid set
            { weight: '70', reps: '8', rpe: '7', setType: 'R' }
          ]
        }
      ]
    },
    {
      id: 'w2',
      createdAt: new Date('2025-02-15T10:00:00Z'),
      notes: 'Entrenamiento fuerte',
      exercises: [
        {
          name: 'Press Banco Plana',
          muscle: 'PECHO',
          type: 'Barra',
          sets: [
            { weight: '105', reps: '3', rpe: '10', setType: 'R' },
            { weight: '0', reps: '0', rpe: '', setType: 'R' } // Invalid 0kg set
          ]
        }
      ]
    },
    {
      id: 'w3',
      createdAt: new Date('2025-02-20T10:00:00Z'),
      notes: '',
      exercises: [
        {
          name: 'Sentadillas',
          muscle: 'PIERNAS',
          type: 'Barra',
          sets: [
            { weight: '140', reps: '5', rpe: '9', setType: 'R' }
          ]
        }
      ]
    }
  ];

  const mockWeightEntries = [
    { id: 'p1', date: '2025-01-01', weight: '75.0', note: 'Inicio año' },
    { id: 'p2', date: '2025-02-01', weight: '74.5', note: 'Control de mes' },
    { id: 'p3', date: '2025-02-18', weight: '74.2', note: 'Bascula mañana' }
  ];

  test('1. Genera un reporte solo de peso sin incluir entrenamientos', () => {
    const config = {
      sections: {
        peso_corporal: { enabled: true, range: { type: 'all' } },
        entrenamientos: { enabled: false },
        prs: { enabled: false },
        progresion_ejercicio: { enabled: false },
        adherencia_asistencia: { enabled: false }
      }
    };

    const report = buildReport({ weightEntries: mockWeightEntries, workouts: mockWorkouts }, config);

    expect(report.secciones.peso_corporal).toBeDefined();
    expect(report.secciones.peso_corporal.total_registros).toBe(3);
    expect(report.secciones.entrenamientos).toBeUndefined();
    expect(report.secciones.prs).toBeUndefined();
    expect(report.meta.secciones_incluidas).toEqual(['peso_corporal']);
  });

  test('2. Permite que distintas secciones usen rangos temporales independientes simultáneamente', () => {
    const config = {
      sections: {
        peso_corporal: { enabled: true, range: { type: 'custom', startDate: '2025-02-01', endDate: '2025-02-28' } },
        entrenamientos: { enabled: true, range: { type: 'lastN', count: 1 } },
        prs: { enabled: true, range: { type: 'all' } }
      }
    };

    const report = buildReport({ weightEntries: mockWeightEntries, workouts: mockWorkouts }, config);

    // Weight range filtered to Feb (2 entries)
    expect(report.secciones.peso_corporal.total_registros).toBe(2);

    // Workouts range filtered to lastN count 1 (1 workout)
    expect(report.secciones.entrenamientos.total_sesiones).toBe(1);

    // PRs range all
    const sentadillaPr = Object.values(report.secciones.prs.prs).find(pr => pr.nombre_ejercicio.toUpperCase().includes('SENTADILLA'));
    expect(sentadillaPr).toBeDefined();
    expect(sentadillaPr.peso_max_kg).toBe(140);
  });

  test('3. Los filtros se aplican exclusivamente a la sección correspondiente', () => {
    const config = {
      sections: {
        peso_corporal: { enabled: true, range: { type: 'all' } },
        entrenamientos: {
          enabled: true,
          range: { type: 'all' },
          filters: { muscles: ['PECHO'] } // Only chest workouts/exercises
        }
      }
    };

    const report = buildReport({ weightEntries: mockWeightEntries, workouts: mockWorkouts }, config);

    // Peso corporal not affected by muscles filter
    expect(report.secciones.peso_corporal.total_registros).toBe(3);

    // Entrenamientos filtered: w3 (Sentadillas - PIERNAS) has no PECHO exercises, so it's excluded
    expect(report.secciones.entrenamientos.total_sesiones).toBe(2);
    report.secciones.entrenamientos.sesiones_detalle.forEach(s => {
      s.ejercicios.forEach(ex => {
        expect(ex.grupo_muscular).toBe('PECHO');
      });
    });
  });

  test('4. El modelo intermedio excluye totalmente las secciones desactivadas', () => {
    const config = {
      sections: {
        peso_corporal: { enabled: true },
        entrenamientos: { enabled: true },
        prs: { enabled: false },
        progresion_ejercicio: { enabled: false },
        adherencia_asistencia: { enabled: false }
      }
    };

    const report = buildReport({ weightEntries: mockWeightEntries, workouts: mockWorkouts }, config);

    expect(Object.keys(report.secciones)).toEqual(['peso_corporal', 'entrenamientos']);
    expect(report.secciones.prs).toBeUndefined();
    expect(report.secciones.progresion_ejercicio).toBeUndefined();
    expect(report.secciones.adherencia_asistencia).toBeUndefined();
  });

  test('5. Las series vacías e inválidas no contaminan PRs ni volumen cuando onlyValidSets está activo', () => {
    const config = {
      sections: {
        entrenamientos: {
          enabled: true,
          range: { type: 'all' },
          filters: { onlyValidSets: true }
        },
        prs: {
          enabled: true,
          range: { type: 'all' },
          filters: { onlyValidSets: true }
        }
      }
    };

    const report = buildReport({ weightEntries: mockWeightEntries, workouts: mockWorkouts }, config);

    // In w1: Remo con barra had 1 empty set + 1 valid set (70kg x 8)
    // Confirm empty set is excluded from exercise series
    const w1Session = report.secciones.entrenamientos.sesiones_detalle.find(s => s.id_sesion === 'w1');
    const remoEx = w1Session.ejercicios.find(ex => ex.nombre_ejercicio.toUpperCase().includes('REMO'));
    expect(remoEx).toBeDefined();
    expect(remoEx.series.length).toBe(1);
    expect(remoEx.series[0].peso_kg).toBe(70);

    // In w2: Press Banco had 105kg x 3 and 0kg x 0. 0kg set is excluded.
    const w2Session = report.secciones.entrenamientos.sesiones_detalle.find(s => s.id_sesion === 'w2');
    const pressEx = w2Session.ejercicios.find(ex => ex.nombre_ejercicio.toUpperCase().includes('PRESS'));
    expect(pressEx).toBeDefined();
    expect(pressEx.series.length).toBe(1);
    expect(pressEx.series[0].peso_kg).toBe(105);

    // PR for Press Banco Plana is 105kg
    const pressPr = Object.values(report.secciones.prs.prs).find(pr => pr.nombre_ejercicio.toUpperCase().includes('PRESS'));
    expect(pressPr.peso_max_kg).toBe(105);
  });

  test('6. Permite registrar dinámicamente nuevas secciones sin modificar el núcleo', () => {
    const customRegistry = new SectionRegistry();

    // Register existing default sections
    customRegistry.register('peso_corporal', (cfg, data) => ({ count: (data.weightEntries || []).length }));

    // Register a brand new custom section handler
    customRegistry.register('custom_cardio', (cfg, data) => ({
      status: 'ok',
      summary: 'Cardio extra summary'
    }));

    const config = {
      sections: {
        peso_corporal: { enabled: true },
        custom_cardio: { enabled: true }
      }
    };

    const report = buildReport({ weightEntries: mockWeightEntries }, config, customRegistry);

    expect(report.secciones.peso_corporal).toEqual({ count: 3 });
    expect(report.secciones.custom_cardio).toEqual({
      status: 'ok',
      summary: 'Cardio extra summary'
    });
    expect(report.meta.secciones_incluidas).toContain('custom_cardio');
  });

  test('7. Renderizador de Markdown consume el modelo intermedio sin reconsultar lógica', () => {
    const config = {
      sections: {
        peso_corporal: { enabled: true },
        entrenamientos: { enabled: true },
        prs: { enabled: true },
        adherencia_asistencia: { enabled: true }
      }
    };

    const report = buildReport({ weightEntries: mockWeightEntries, workouts: mockWorkouts }, config);
    const md = renderReportToMarkdown(report);

    expect(md).toContain('# ZenithFit — Reporte de Entrenamiento');
    expect(md).toContain('## Peso Corporal');
    expect(md).toContain('## Resumen de Entrenamientos');
    expect(md).toContain('## Récords (PRs)');
    expect(md).toContain('## Adherencia y Asistencia');
  });
});
