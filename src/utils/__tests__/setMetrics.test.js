import { describe, test, expect } from 'vitest';
import {
  normalizeSet,
  isValidCompletedReps,
  shouldUpdateSetTimestamp,
  getValOrFallback
} from '../setMetrics';
import {
  createNewDropset,
  removeDropFromSet
} from '../dropSet';
import {
  buildMergedWorkoutData
} from '../mergeHelpers';
import {
  generateExportData,
  generateMarkdownExport
} from '../exportHelpers';
import {
  normalizeMcpSet,
  formatWorkoutsToMarkdown as formatMcpWorkoutsToMarkdown,
  formatRoutinesToMarkdown as formatMcpRoutinesToMarkdown
} from '../../../zenith-mcp/dropSetUtils.cjs';

describe('Suite de Pruebas Reales de Producción de Dropsets (Issue #48)', () => {
  // 1. Importar conserva setKind, principal, drops y objetivos RIR 0
  test('1. Importar una dropset conserva setKind, principal, drops y objetivo RIR 0', () => {
    const rawImportSet = {
      setKind: 'dropset',
      setType: 'R',
      weight: 80,
      reps: 8,
      rpe: 8,
      targetRpe: 0, // RIR 0 (al fallo)
      drops: [
        { weight: 60, reps: 10, rpe: 9, targetRpe: 0 },
        { weight: 40, reps: 12, rpe: 10, targetRpe: 1 }
      ]
    };
    const imported = normalizeSet(rawImportSet);
    expect(imported.setKind).toBe('dropset');
    expect(imported.setType).toBe('R');
    expect(imported.weight).toBe(80);
    expect(imported.targetRpe).toBe(0); // Debe conservar 0 como número
    expect(imported.drops).toHaveLength(2);
    expect(imported.drops[0].weight).toBe(60);
    expect(imported.drops[0].targetRpe).toBe(0); // Debe conservar 0
    expect(imported.drops[1].weight).toBe(40);
    expect(imported.drops[1].targetRpe).toBe(1);
  });

  // 2. Exportación ejecuta helper real exportHelpers.js
  test('2. generateExportData y generateMarkdownExport ejecutan la exportación real de producción', () => {
    const mockWorkouts = [
      {
        id: 'w1',
        name: 'ENTRENO POTENCIA',
        createdAt: new Date('2026-08-01T10:00:00Z'),
        sessionType: 'strength',
        exercises: [
          {
            name: 'PRESS BANCA INCLINADO',
            muscle: 'PECHO',
            type: 'BARRA',
            sets: [
              {
                setKind: 'dropset',
                setType: 'R',
                weight: 100,
                reps: 5,
                rpe: 8,
                targetRpe: 0,
                timestamp: '10:15:00',
                drops: [
                  { id: 'd1', weight: 80, reps: 8, rpe: 9, targetRpe: 0 },
                  { id: 'd2', weight: 60, reps: 10, rpe: 10, targetRpe: 0 }
                ]
              }
            ]
          }
        ]
      }
    ];

    const data = generateExportData(mockWorkouts);
    expect(data.sesiones_detalle).toHaveLength(1);

    const setExportado = data.sesiones_detalle[0].ejercicios[0].series[0];
    expect(setExportado.setKind).toBe('dropset');
    expect(setExportado.target_rpe).toBe(0);
    expect(setExportado.hora_registro).toBe('10:15:00');
    expect(setExportado.drops).toHaveLength(2);
    expect(setExportado.drops[0].target_rpe).toBe(0);
    expect(setExportado.drops[0]["1rm_estimado_kg"]).toBeGreaterThan(0); // 1RM independiente de D1

    const md = generateMarkdownExport(data);
    expect(md).toContain('PRESS BANCA INCLINADO');
    expect(md).toContain('10:15:00');
    expect(md).toContain('↳ D1');
  });

  // 3. Helper de timestamp de producción
  test('3. isValidCompletedReps y shouldUpdateSetTimestamp de producción deciden la hora global', () => {
    expect(isValidCompletedReps('')).toBe(false);
    expect(isValidCompletedReps(null)).toBe(false);
    expect(isValidCompletedReps(0)).toBe(false);
    expect(isValidCompletedReps('0')).toBe(false);
    expect(isValidCompletedReps(-5)).toBe(false);
    expect(isValidCompletedReps('abc')).toBe(false);
    expect(isValidCompletedReps(10)).toBe(true);
    expect(isValidCompletedReps('8')).toBe(true);

    const normalSet = { setKind: 'normal', drops: [] };
    const dropset = {
      setKind: 'dropset',
      drops: [{ id: 'd1' }, { id: 'd2' }]
    };

    // Serie normal con repetición positiva -> actualiza hora
    expect(shouldUpdateSetTimestamp(normalSet, { isDrop: false, reps: 8 })).toBe(true);

    // Serie normal con repetición 0 -> NO actualiza hora
    expect(shouldUpdateSetTimestamp(normalSet, { isDrop: false, reps: 0 })).toBe(false);

    // Serie principal de una dropset si existe D2 -> NO actualiza hora
    expect(shouldUpdateSetTimestamp(dropset, { isDrop: false, reps: 8 })).toBe(false);

    // D1 intermedio de una dropset con 2 drops -> NO actualiza hora
    expect(shouldUpdateSetTimestamp(dropset, { isDrop: true, dropIndex: 0, reps: 8 })).toBe(false);

    // Último drop (D2, dropIndex: 1) con reps positivas -> SÍ actualiza hora
    expect(shouldUpdateSetTimestamp(dropset, { isDrop: true, dropIndex: 1, reps: 6 })).toBe(true);
  });

  // 4. Módulo CommonJS del MCP (zenith-mcp/dropSetUtils.cjs)
  test('4. dropSetUtils.cjs del MCP normaliza y formatea rutinas y mapa de PRs con orígenes separados', () => {
    const rawMcpSet = {
      setKind: 'dropset',
      setType: 'W', // Debe normalizarse a R
      targetRpe: 0, // RIR 0
      drops: [{ targetRpe: 0 }]
    };

    const norm = normalizeMcpSet(rawMcpSet);
    expect(norm.setKind).toBe('dropset');
    expect(norm.setType).toBe('R');
    expect(norm.targetRpe).toBe(0);
    expect(norm.drops[0].targetRpe).toBe(0);

    const mockWorkoutsForMCP = [
      {
        createdAt: { toDate: () => new Date('2026-08-01') },
        exercises: [
          {
            name: 'PRESS BANCA',
            sets: [
              {
                setKind: 'dropset',
                setType: 'R',
                weight: 100, // Mayor peso en Principal
                reps: 1,
                rpe: 10,
                drops: [
                  { weight: 90, reps: 10, rpe: 10 } // Mayor 1RM estimado en D1: 90 * (36/27) = 120kg vs 100kg
                ]
              }
            ]
          }
        ]
      }
    ];

    const mcpMd = formatMcpWorkoutsToMarkdown(mockWorkoutsForMCP);
    expect(mcpMd).toContain('Peso máximo: 100kg (Principal)');
    expect(mcpMd).toContain('1RM estimado: 120kg (D1)');

    const mockRoutines = [
      {
        id: 'r1',
        name: 'RUTINA FUERZA',
        exercises: [
          {
            name: 'PRESS BANCA',
            muscle: 'PECHO',
            sets: [
              { setKind: 'dropset', setType: 'R', reps: '6-8', targetRpe: 0, drops: [{ reps: '8-10', targetRpe: 0 }] }
            ]
          }
        ]
      }
    ];

    const routineMd = formatMcpRoutinesToMarkdown(mockRoutines);
    expect(routineMd).toContain('@RPE0');
  });

  // 5. Fusionador real buildMergedWorkoutData conservando targetRpe 0 y effortScale
  test('5. buildMergedWorkoutData conserva targetRpe 0 y effortScale', () => {
    const workoutA = {
      name: 'Entreno A',
      effortScale: 'RIR',
      createdAt: new Date('2026-08-01')
    };
    const workoutB = {
      name: 'Entreno B',
      effortScale: 'RIR',
      createdAt: new Date('2026-08-01')
    };

    const mergedExercises = [
      {
        name: 'PRESS BANCA',
        muscle: 'PECHO',
        type: 'BARRA',
        sets: [
          {
            setKind: 'dropset',
            setType: 'R',
            weight: 100,
            reps: 5,
            targetRpe: 0, // RIR 0
            effortScale: 'RIR',
            drops: [
              { id: 'd1', weight: 80, reps: 8, targetRpe: 0 }
            ]
          }
        ]
      }
    ];

    const mergedData = buildMergedWorkoutData({ workoutA, workoutB, mergedExercises });
    const setGuardada = mergedData.exercises[0].sets[0];

    expect(setGuardada.targetRpe).toBe(0);
    expect(setGuardada.effortScale).toBe('RIR');
    expect(setGuardada.drops[0].targetRpe).toBe(0);
  });

  // 6. Imposibilidad de borrar D1 sin cambio explícito a normal
  test('6. removeDropFromSet impide borrar D1 cuando sólo queda un drop', () => {
    const dropsetOneDrop = createNewDropset({ weight: 50, reps: 10 });
    const dropId = dropsetOneDrop.drops[0].id;

    const attempted = removeDropFromSet(dropsetOneDrop, dropId);
    expect(attempted.drops).toHaveLength(1);
    expect(attempted.setKind).toBe('dropset');
  });

  // 7. Límite defensivo de 14 drops
  test('7. normalizeSet limita arrays grandes a máximo 14 drops', () => {
    const bigArray = Array.from({ length: 25 }, () => ({ weight: 10, reps: 10 }));
    const norm = normalizeSet({ setKind: 'dropset', weight: 50, reps: 10, drops: bigArray });
    expect(norm.drops).toHaveLength(14);
  });

  // 8. getValOrFallback preserva cero
  test('8. getValOrFallback preserva 0 y "0"', () => {
    expect(getValOrFallback(0, null)).toBe(0);
    expect(getValOrFallback('0', null)).toBe('0');
    expect(getValOrFallback('', null)).toBe(null);
    expect(getValOrFallback(null, null)).toBe(null);
    expect(getValOrFallback(undefined, null)).toBe(null);
  });
});
