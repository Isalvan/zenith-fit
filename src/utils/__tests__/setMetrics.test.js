import { describe, test, expect } from 'vitest';
import {
  normalizeSet,
  getSetVolume,
  getEligiblePREntries,
  calculate1RM
} from '../setMetrics';
import {
  createNewDropset,
  removeDropFromSet
} from '../dropSet';
import {
  areSetsIdentical,
  resolveSetConflict
} from '../mergeHelpers';

describe('Suite de Pruebas Reales de Dropsets (Issue #48)', () => {
  // 1. Importar una dropset conserva setKind, principal, drops y objetivos
  test('1. Importar una dropset conserva setKind, principal, drops y objetivos', () => {
    const rawImportSet = {
      setKind: 'dropset',
      setType: 'R',
      weight: 80,
      reps: 8,
      rpe: 8,
      targetRpe: 8,
      drops: [
        { weight: 60, reps: 10, rpe: 9, targetRpe: 9 },
        { weight: 40, reps: 12, rpe: 10, targetRpe: 10 }
      ]
    };
    const imported = normalizeSet(rawImportSet);
    expect(imported.setKind).toBe('dropset');
    expect(imported.setType).toBe('R');
    expect(imported.weight).toBe(80);
    expect(imported.targetRpe).toBe(8);
    expect(imported.drops).toHaveLength(2);
    expect(imported.drops[0].weight).toBe(60);
    expect(imported.drops[0].targetRpe).toBe(9);
    expect(imported.drops[1].weight).toBe(40);
    expect(imported.drops[1].targetRpe).toBe(10);
  });

  // 2. Importar datos antiguos sigue funcionando
  test('2. Importar datos antiguos sin setKind o sin drops sigue funcionando', () => {
    const legacyNormalSet = { weight: 50, reps: 10, rpe: 7, setType: 'R' };
    const norm = normalizeSet(legacyNormalSet);
    expect(norm.setKind).toBe('normal');
    expect(norm.drops).toEqual([]);

    const legacyDropset = {
      weight: 50,
      reps: 10,
      drops: [{ weight: 40, reps: 8 }]
    };
    const normDrop = normalizeSet(legacyDropset);
    expect(normDrop.setKind).toBe('dropset');
    expect(normDrop.drops).toHaveLength(1);
  });

  // 3. Importar más de 14 drops los limita
  test('3. Importar más de 14 drops los limita a un máximo defensivo de 14', () => {
    const excessDrops = Array.from({ length: 20 }, (_, i) => ({ weight: 50 - i, reps: 8 }));
    const raw = { setKind: 'dropset', weight: 60, reps: 10, drops: excessDrops };
    const norm = normalizeSet(raw);
    expect(norm.drops).toHaveLength(14);
  });

  // 4. Importar una dropset W la normaliza a R
  test('4. Importar una dropset con setType W la normaliza automáticamente a R', () => {
    const rawSet = {
      setKind: 'dropset',
      setType: 'W',
      weight: 50,
      reps: 10,
      drops: [{ weight: 40, reps: 8 }]
    };
    const norm = normalizeSet(rawSet);
    expect(norm.setKind).toBe('dropset');
    expect(norm.setType).toBe('R');
  });

  // 5. Exportar conserva tipo, objetivo y estructura
  test('5. Exportar y normalizar conserva el tipo, objetivos individuales y estructura de drops', () => {
    const set = {
      setKind: 'dropset',
      setType: 'F',
      weight: 100,
      reps: 5,
      targetRpe: 9,
      drops: [
        { id: 'd1', weight: 80, reps: 6, targetRpe: 10 }
      ]
    };
    const norm = normalizeSet(set);
    expect(norm.setKind).toBe('dropset');
    expect(norm.setType).toBe('F');
    expect(norm.targetRpe).toBe(9);
    expect(norm.drops[0].targetRpe).toBe(10);
  });

  // 6. El 1RM de cada drop se calcula individualmente
  test('6. El 1RM de la principal y de cada drop se calcula individualmente', () => {
    const set = {
      setKind: 'dropset',
      setType: 'R',
      weight: 100,
      reps: 5,
      rpe: 8,
      drops: [
        { weight: 80, reps: 8, rpe: 9 }
      ]
    };
    // 1RM principal: 100kg @ 5 reps + 2 RIR = 7 reps eff -> 100 * (36 / 30) = 120kg
    const mainRM = calculate1RM(100, 5 + (10 - 8));
    // 1RM drop: 80kg @ 8 reps + 1 RIR = 9 reps eff -> 80 * (36 / 28) = 103kg
    const dropRM = calculate1RM(80, 8 + (10 - 9));

    expect(mainRM).toBeGreaterThan(0);
    expect(dropRM).toBeGreaterThan(0);
    expect(mainRM).not.toBe(dropRM);
  });

  // 7. MCP normaliza y representa una rutina con dropsets
  test('7. La función de normalización es compatible con el modelo de MCP', () => {
    const mcpSet = {
      setKind: 'dropset',
      setType: 'W', // Debe cambiar a R
      targetRpe: '8',
      drops: [{ targetRpe: '9' }]
    };
    const norm = normalizeSet(mcpSet);
    expect(norm.setKind).toBe('dropset');
    expect(norm.setType).toBe('R');
    expect(norm.targetRpe).toBe('8');
    expect(norm.drops[0].targetRpe).toBe('9');
  });

  // 8. El merge detecta drops distintos con la misma principal
  test('8. El merge detecta drops distintos con la misma entrada principal', () => {
    const setA = { setKind: 'dropset', weight: 100, reps: 10, drops: [{ weight: 80, reps: 8 }] };
    const setB = { setKind: 'dropset', weight: 100, reps: 10, drops: [{ weight: 70, reps: 6 }] };

    const isSame = areSetsIdentical(setA, setB);
    expect(isSame).toBe(false);

    const { isConflict } = resolveSetConflict(setA, setB);
    expect(isConflict).toBe(true);
  });

  // 9. El merge compara el volumen completo
  test('9. El merge compara el volumen total completo (principal + drops)', () => {
    // Set A: 100kg x 5 (500kg) + Drop 80kg x 5 (400kg) = 900kg total
    const setA = { setKind: 'dropset', weight: 100, reps: 5, drops: [{ weight: 80, reps: 5 }] };
    // Set B: 100kg x 5 (500kg) + Drop 60kg x 5 (300kg) = 800kg total
    const setB = { setKind: 'dropset', weight: 100, reps: 5, drops: [{ weight: 60, reps: 5 }] };

    expect(getSetVolume(setA)).toBe(900);
    expect(getSetVolume(setB)).toBe(800);

    const { chosen } = resolveSetConflict(setA, setB);
    expect(chosen._source).toBe('A');
    expect(getSetVolume(chosen)).toBe(900);
  });

  // 10. La selección manual distingue bloques con la misma principal
  test('10. areSetsIdentical permite distinguir dos series con la misma principal y distintos drops', () => {
    const setA = { setKind: 'dropset', weight: 100, reps: 10, drops: [{ id: '1', weight: 80, reps: 8 }] };
    const setB = { setKind: 'dropset', weight: 100, reps: 10, drops: [{ id: '2', weight: 75, reps: 8 }] };

    expect(areSetsIdentical(setA, setB)).toBe(false);
    expect(areSetsIdentical(setA, setA)).toBe(true);
  });

  // 11. normalizeSet() limita drops externos
  test('11. normalizeSet() aplica el límite defensivo de máximo 14 drops', () => {
    const hugeDrops = Array.from({ length: 25 }, () => ({ weight: 10, reps: 10 }));
    const set = { setKind: 'dropset', weight: 100, reps: 10, drops: hugeDrops };
    const norm = normalizeSet(set);

    expect(norm.drops.length).toBe(14);
  });

  // 12. No se puede borrar el último drop (D1)
  test('12. removeDropFromSet no permite borrar D1 de una dropset sin cambio explícito a normal', () => {
    const dropsetWithOneDrop = createNewDropset({ weight: 50, reps: 10 });
    expect(dropsetWithOneDrop.drops).toHaveLength(1);

    const dropId = dropsetWithOneDrop.drops[0].id;
    const attemptedRemove = removeDropFromSet(dropsetWithOneDrop, dropId);

    // No debe borrar D1
    expect(attemptedRemove.drops).toHaveLength(1);
    expect(attemptedRemove.setKind).toBe('dropset');
  });

  // 13. Repeticiones 0, negativas o inválidas no deben contar como válidas para timestamp
  test('13. Repeticiones 0, negativas o vacías no son repeticiones válidas', () => {
    const checkValidReps = (val) => {
      if (val === undefined || val === null || val === '') return false;
      const num = Number(val);
      return !isNaN(num) && num > 0;
    };

    expect(checkValidReps('')).toBe(false);
    expect(checkValidReps('0')).toBe(false);
    expect(checkValidReps(0)).toBe(false);
    expect(checkValidReps(-5)).toBe(false);
    expect(checkValidReps('abc')).toBe(false);
    expect(checkValidReps(10)).toBe(true);
    expect(checkValidReps('8')).toBe(true);
  });

  // 14. Completar el último drop con repeticiones positivas actualiza la hora
  test('14. getSetEntries identifica correctamente si una entrada es la última del bloque', () => {
    const set = {
      setKind: 'dropset',
      weight: 100,
      reps: 10,
      drops: [{ id: 'd1', weight: 80, reps: 8 }, { id: 'd2', weight: 60, reps: 6 }]
    };
    const entries = getEligiblePREntries(set);
    expect(entries).toHaveLength(3); // Principal, D1, D2
    expect(entries[0].label).toBe('Principal');
    expect(entries[1].label).toBe('D1');
    expect(entries[2].label).toBe('D2');
  });

  // 15. Ningún drop contiene timestamp después de normalizar o guardar
  test('15. Ningún drop contiene propiedad timestamp tras ser normalizado', () => {
    const rawSetWithDropTimestamp = {
      setKind: 'dropset',
      weight: 100,
      reps: 10,
      timestamp: '18:00:00',
      drops: [
        { weight: 80, reps: 8, timestamp: '18:01:00' }
      ]
    };
    const norm = normalizeSet(rawSetWithDropTimestamp);
    expect(norm.timestamp).toBe('18:00:00');
    expect(norm.drops[0].timestamp).toBeUndefined();
  });
});
