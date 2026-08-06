import { describe, it, expect } from 'vitest';
import {
  normalizeDrop,
  normalizeSet,
  getValidDrops,
  getSetVolume,
  getSetReps,
  getSetCompletionTimestamp,
  isMainSetEligibleForPR,
  getExerciseVolume,
  getExerciseReps,
  MAX_DROPS_PER_SET
} from '../setMetrics';
import {
  createEmptyDrop,
  addDropToSet,
  updateDropInSet,
  removeDropFromSet,
  hasPartialDrop
} from '../dropSet';

describe('setMetrics', () => {
  it('normalizeDrop maneja drops parciales o nulos', () => {
    expect(normalizeDrop(null)).toBeNull();
    const d = normalizeDrop({ weight: 50 });
    expect(d.weight).toBe(50);
    expect(d.reps).toBe(0);
    expect(d.id).toBeDefined();
  });

  it('normalizeSet inicializa drops como array vacio si no existe', () => {
    const s = normalizeSet({ weight: 100, reps: 5 });
    expect(s.drops).toEqual([]);
    
    const s2 = normalizeSet({ weight: 100, reps: 5, drops: [{ weight: 50, reps: 5 }] });
    expect(s2.drops.length).toBe(1);
    expect(s2.drops[0].weight).toBe(50);
  });

  it('getValidDrops filtra drops incompletos o vacios', () => {
    const s = {
      drops: [
        { weight: 50, reps: 10 },
        { weight: 0, reps: 10 },
        { weight: 50, reps: 0 },
        { weight: 40, reps: 8 }
      ]
    };
    const valid = getValidDrops(s);
    expect(valid.length).toBe(2);
    expect(valid[0].weight).toBe(50);
    expect(valid[1].weight).toBe(40);
  });

  it('getSetVolume suma volumen de principal y drops validos', () => {
    const s = {
      weight: 100, reps: 10,
      drops: [
        { weight: 80, reps: 5 },
        { weight: 0, reps: 5 } // Invalido
      ]
    };
    expect(getSetVolume(s)).toBe(100 * 10 + 80 * 5); // 1000 + 400 = 1400
  });

  it('getSetReps suma reps de principal y drops validos', () => {
    const s = {
      weight: 100, reps: 10,
      drops: [
        { weight: 80, reps: 5 }
      ]
    };
    expect(getSetReps(s)).toBe(15);
  });

  it('isMainSetEligibleForPR excluye calentamientos y vacios, acepta R y F', () => {
    expect(isMainSetEligibleForPR({ setType: 'W', weight: 100, reps: 5 })).toBe(false);
    expect(isMainSetEligibleForPR({ setType: 'R', weight: 0, reps: 0 })).toBe(false);
    expect(isMainSetEligibleForPR({ setType: 'R', weight: 100, reps: 5 })).toBe(true);
    expect(isMainSetEligibleForPR({ setType: 'F', weight: 100, reps: 5 })).toBe(true);
  });

  it('getSetCompletionTimestamp usa el ultimo drop con timestamp o la principal', () => {
    const s = {
      timestamp: '10:00:00',
      drops: [
        { weight: 80, reps: 5, timestamp: '10:01:00' },
        { weight: 60, reps: 5, timestamp: '10:02:00' }
      ]
    };
    expect(getSetCompletionTimestamp(s)).toBe('10:02:00');
    
    const s2 = { timestamp: '10:00:00', drops: [] };
    expect(getSetCompletionTimestamp(s2)).toBe('10:00:00');
  });

  it('getExerciseVolume y getExerciseReps suman todas las series', () => {
    const exercise = {
      sets: [
        { weight: 100, reps: 10, drops: [{ weight: 80, reps: 5 }] }, // vol: 1400, reps: 15
        { weight: 100, reps: 5, drops: [] } // vol: 500, reps: 5
      ]
    };
    expect(getExerciseVolume(exercise)).toBe(1900);
    expect(getExerciseReps(exercise)).toBe(20);
  });
});

describe('dropSet', () => {
  it('createEmptyDrop crea un drop vacio con id', () => {
    const d = createEmptyDrop();
    expect(d.id).toBeDefined();
    expect(d.weight).toBe('');
    expect(d.reps).toBe('');
  });

  it('addDropToSet añade drop respetando el limite', () => {
    let s = { drops: [] };
    s = addDropToSet(s);
    expect(s.drops.length).toBe(1);
    
    // Add up to limit
    for (let i = 0; i < MAX_DROPS_PER_SET + 2; i++) {
      s = addDropToSet(s);
    }
    expect(s.drops.length).toBe(MAX_DROPS_PER_SET);
  });

  it('updateDropInSet actualiza correctamente', () => {
    const d1 = createEmptyDrop();
    const s = { drops: [d1] };
    const updated = updateDropInSet(s, d1.id, { weight: 50, reps: 10 });
    expect(updated.drops[0].weight).toBe(50);
    expect(updated.drops[0].reps).toBe(10);
  });

  it('removeDropFromSet elimina correctamente', () => {
    const d1 = createEmptyDrop();
    const s = { drops: [d1] };
    const updated = removeDropFromSet(s, d1.id);
    expect(updated.drops.length).toBe(0);
  });

  it('hasPartialDrop detecta drops con un campo lleno y el otro no', () => {
    const s1 = { drops: [{ weight: 50, reps: '' }] };
    expect(hasPartialDrop(s1)).toBe(true);

    const s2 = { drops: [{ weight: '', reps: 10 }] };
    expect(hasPartialDrop(s2)).toBe(true);

    const s3 = { drops: [{ weight: 50, reps: 10 }] };
    expect(hasPartialDrop(s3)).toBe(false);

    const s4 = { drops: [{ weight: '', reps: '' }] }; // vacio no es parcial
    expect(hasPartialDrop(s4)).toBe(false);
  });
});
