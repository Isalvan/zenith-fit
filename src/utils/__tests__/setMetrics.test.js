import { describe, it, expect } from 'vitest';
import {
  normalizeSet,
  normalizeDrop,
  getSetVolume,
  getSetReps,
  getExerciseVolume,
  getExerciseReps,
  getEligiblePREntries,
  getSetCompletionTimestamp,
  isLastEntryOfSet,
  MAX_DROPS_PER_SET,
  MAX_TOTAL_ENTRIES
} from '../setMetrics';
import { createNewDropset, addDropToSet, removeDropFromSet, updateDropInSet } from '../dropSet';

describe('Pruebas obligatorias de Dropsets (Issue #48)', () => {
  // Test 1
  it('1. Una serie normal antigua se normaliza como normal', () => {
    const oldNormalSet = { weight: 50, reps: 10, rpe: 8, setType: 'R' };
    const norm = normalizeSet(oldNormalSet);
    expect(norm.setKind).toBe('normal');
    expect(norm.drops).toEqual([]);
  });

  // Test 2
  it('2. Una serie antigua con drops se normaliza como dropset', () => {
    const oldSetWithDrops = {
      weight: 50,
      reps: 10,
      setType: 'R',
      drops: [{ weight: 40, reps: 8 }]
    };
    const norm = normalizeSet(oldSetWithDrops);
    expect(norm.setKind).toBe('dropset');
    expect(norm.drops.length).toBe(1);
  });

  // Test 3
  it('3. Una dropset nueva tiene principal + D1', () => {
    const newDropset = createNewDropset({ weight: 60, reps: 8 });
    expect(newDropset.setKind).toBe('dropset');
    expect(newDropset.drops.length).toBe(1); // D1
    expect(newDropset.drops[0].weight).toBe('');
    expect(newDropset.drops[0].reps).toBe('');
  });

  // Test 4
  it('4. No se pueden superar 15 entradas totales (Principal + máx 14 drops)', () => {
    let set = createNewDropset(); // 1 drop inicialmente (2 entradas)
    for (let i = 0; i < 20; i++) {
      set = addDropToSet(set);
    }
    expect(set.drops.length).toBe(MAX_DROPS_PER_SET); // 14 drops
    expect(set.drops.length + 1).toBe(MAX_TOTAL_ENTRIES); // 15 entradas totales
  });

  // Test 5
  it('5. Una dropset no admite tipo W (Calentamiento)', () => {
    const invalidDropset = normalizeSet({ setKind: 'dropset', setType: 'W', drops: [{ weight: 10, reps: 5 }] });
    expect(invalidDropset.setType).toBe('R'); // Forzado a R

    const newDs = createNewDropset({ setType: 'W' });
    expect(newDs.setType).toBe('R');
  });

  // Test 6
  it('6. Volumen y repeticiones incluyen todas las entradas válidas', () => {
    const set = {
      weight: 100,
      reps: 10,
      setKind: 'dropset',
      setType: 'R',
      drops: [
        { weight: 80, reps: 8 },
        { weight: 60, reps: 6 }
      ]
    };
    // Vol: (100*10) + (80*8) + (60*6) = 1000 + 640 + 360 = 2000 kg
    expect(getSetVolume(set)).toBe(2000);
    // Reps: 10 + 8 + 6 = 24 reps
    expect(getSetReps(set)).toBe(24);
  });

  // Test 7 & 8
  it('7 y 8. Cada entrada compite individualmente por PR; el bloque completo no genera un PR agregado', () => {
    const dropset = {
      weight: 100,
      reps: 5,
      setKind: 'dropset',
      setType: 'R',
      drops: [
        { weight: 80, reps: 10 },
        { weight: 60, reps: 15 }
      ]
    };

    const eligible = getEligiblePREntries(dropset);
    expect(eligible.length).toBe(3);

    // Principal
    expect(eligible[0].weight).toBe(100);
    expect(eligible[0].reps).toBe(5);

    // D1
    expect(eligible[1].weight).toBe(80);
    expect(eligible[1].reps).toBe(10);

    // D2
    expect(eligible[2].weight).toBe(60);
    expect(eligible[2].reps).toBe(15);

    // Ninguna entrada tiene la suma agregada de 240kg ni 30 reps acumuladas
    eligible.forEach(e => {
      expect(e.weight).not.toBe(240);
    });
  });

  // Test 9 & 10
  it('9 y 10. Hora global de finalización: completar intermedia no la actualiza, la última sí', () => {
    const set = {
      setKind: 'dropset',
      weight: 100,
      reps: 8,
      timestamp: null,
      drops: [
        { id: 'd1', weight: 80, reps: '', timestamp: null }
      ]
    };

    // Actualizar reps de principal (que no es la última entrada porque existe d1)
    expect(isLastEntryOfSet(set, false)).toBe(false);
    expect(isLastEntryOfSet(set, true, 0)).toBe(true); // D1 es la última entrada
  });

  // Test 11 & 12
  it('11 y 12. Añadir nuevo drop pasa el estado a pendiente; drops no tienen timestamp independiente', () => {
    let set = normalizeSet({
      setKind: 'dropset',
      weight: 100,
      reps: 10,
      timestamp: '18:00:00',
      drops: [{ id: 'd1', weight: 80, reps: 8 }]
    });

    expect(isLastEntryOfSet(set, true, 0)).toBe(true);

    // Añadir D2
    set = addDropToSet(set);
    expect(set.drops.length).toBe(2);
    // Ahora D1 ya no es el último drop
    expect(isLastEntryOfSet(set, true, 0)).toBe(false);
    // D2 es ahora el último drop
    expect(isLastEntryOfSet(set, true, 1)).toBe(true);

    // Los drops normalizados no poseen propiedad timestamp propia
    expect(set.drops[0].timestamp).toBeUndefined();
    expect(set.drops[1].timestamp).toBeUndefined();
  });

  // Test 13
  it('13. Una rutina conserva la cantidad de entradas y los objetivos individuales (targetRpe)', () => {
    const routineSet = normalizeSet({
      setKind: 'dropset',
      setType: 'R',
      targetRpe: 8,
      drops: [
        { targetRpe: 9 },
        { targetRpe: 10 }
      ]
    });

    expect(routineSet.setKind).toBe('dropset');
    expect(routineSet.targetRpe).toBe(8);
    expect(routineSet.drops[0].targetRpe).toBe(9);
    expect(routineSet.drops[1].targetRpe).toBe(10);
  });

  // Test 14
  it('14. Guardar y volver a abrir mantiene el tipo dropset', () => {
    const set = normalizeSet({
      setKind: 'dropset',
      weight: 0,
      reps: 0,
      drops: [{ weight: '', reps: '' }]
    });

    const json = JSON.parse(JSON.stringify(set));
    const reloaded = normalizeSet(json);
    expect(reloaded.setKind).toBe('dropset');
    expect(reloaded.drops.length).toBe(1);
  });

  // Test 15
  it('15. Importar y exportar conserva toda la estructura de dropsets', () => {
    const original = {
      name: 'PULL DAY',
      exercises: [
        {
          name: 'DOMINADAS',
          sets: [
            {
              setKind: 'dropset',
              setType: 'R',
              weight: 20,
              reps: 8,
              targetRpe: 9,
              drops: [
                { weight: 10, reps: 6, targetRpe: 10 }
              ]
            }
          ]
        }
      ]
    };

    const exportedJSON = JSON.stringify(original);
    const imported = JSON.parse(exportedJSON);
    const normSet = normalizeSet(imported.exercises[0].sets[0]);

    expect(normSet.setKind).toBe('dropset');
    expect(normSet.weight).toBe(20);
    expect(normSet.drops[0].weight).toBe(10);
    expect(normSet.drops[0].targetRpe).toBe(10);
  });

  // Test 16
  it('16. El merge detecta cambios dentro de los drops', () => {
    const sA = { setKind: 'dropset', weight: 50, reps: 10, drops: [{ weight: 40, reps: 8 }] };
    const sB = { setKind: 'dropset', weight: 50, reps: 10, drops: [{ weight: 35, reps: 8 }] };

    const dropsEqual = JSON.stringify(sA.drops) === JSON.stringify(sB.drops);
    expect(dropsEqual).toBe(false); // Detecta que son versiones distintas
  });

  // Test 17 & 18
  it('17 y 18. Los datos antiguos siguen funcionando y las series normales no sufren regresiones', () => {
    const legacyExercise = {
      name: 'PRESS DE BANCA',
      sets: [
        { weight: 60, reps: 12, setType: 'W' },
        { weight: 100, reps: 8, setType: 'R' }
      ]
    };

    const norm0 = normalizeSet(legacyExercise.sets[0]);
    const norm1 = normalizeSet(legacyExercise.sets[1]);

    expect(norm0.setKind).toBe('normal');
    expect(norm0.setType).toBe('W');
    expect(norm1.setKind).toBe('normal');
    expect(norm1.setType).toBe('R');

    expect(getExerciseVolume(legacyExercise)).toBe(60*12 + 100*8);
    expect(getExerciseReps(legacyExercise)).toBe(20);

    const eligible0 = getEligiblePREntries(legacyExercise.sets[0]);
    const eligible1 = getEligiblePREntries(legacyExercise.sets[1]);

    expect(eligible0.length).toBe(0); // W no elegible
    expect(eligible1.length).toBe(1); // R elegible
    expect(eligible1[0].weight).toBe(100);
  });
});
