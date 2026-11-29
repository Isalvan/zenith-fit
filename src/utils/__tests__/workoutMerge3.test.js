import { describe, expect, it } from 'vitest';
import { captureWorkoutBase, mergeWorkout3, sameWorkoutVersion } from '../workoutMerge3';

const set = weight => ({ weight, reps: 10 });
const workout = sets => ({ exercises: [{ name: 'Press', sets }], notes: 'Base', startTime: '10:00', endTime: '11:00' });
const copy = value => JSON.parse(JSON.stringify(value));

describe('fusión de entrenos a tres bandas', () => {
  it('guarda mis cambios sin cambios ajenos y no muta los argumentos', () => {
    const base = workout([set(10)]), mine = workout([set(20)]);
    const before = copy([base, mine]);
    expect(mergeWorkout3(base, mine, base)).toEqual({ data: mine, conflicts: 0 });
    expect([base, mine]).toEqual(before);
  });
  it('conserva cambios en series distintas pese a regenerar IDs', () => {
    const base = workout([set(10), set(20)]), mine = workout([set(15), set(20)]), theirs = workout([set(10), set(25)]);
    base.exercises[0].id = 1;
    mine.exercises[0].id = 2;
    const result = mergeWorkout3(base, mine, theirs);
    expect(result.data.exercises[0].sets).toEqual([set(15), set(25)]);
    expect(result.conflicts).toBe(0);
  });
  it('mi versión gana un conflicto real', () => {
    const result = mergeWorkout3(workout([set(10)]), workout([set(15)]), workout([set(25)]));
    expect(result.data.exercises[0].sets).toEqual([set(15)]);
    expect(result.conflicts).toBe(1);
  });
  it('no cuenta como conflicto un cambio idéntico ni la normalización del formulario', () => {
    const base = workout([set(10)]), mine = workout([{ ...set(10), id: 'new', setKind: 'normal', setType: 'R', rpe: null, targetRpe: null, timestamp: null, completedAt: null, effortScale: 'RPE', drops: [] }]);
    const theirs = workout([set(25)]);
    expect(mergeWorkout3(base, mine, theirs).data.exercises[0].sets).toEqual([set(25)]);
    expect(mergeWorkout3(base, theirs, theirs).conflicts).toBe(0);
  });
  it('conserva las series añadidas por ellos y por ambos en el mismo índice', () => {
    const base = workout([set(10)]), theirs = workout([set(10), set(25)]);
    expect(mergeWorkout3(base, base, theirs).data.exercises[0].sets).toEqual(theirs.exercises[0].sets);
    expect(mergeWorkout3(base, workout([set(10), set(20)]), theirs).data.exercises[0].sets).toEqual([set(10), set(20), set(25)]);
  });
  it.each([false, true])('solo borra mi serie si ellos no la tocaron (tocada: %s)', changed => {
    const result = mergeWorkout3(workout([set(10), set(20)]), workout([set(10)]), workout([set(10), set(changed ? 25 : 20)]));
    expect(result.data.exercises[0].sets).toEqual(changed ? [set(10), set(25)] : [set(10)]);
  });
  it('aplica la misma regla a los borrados de ellos', () => {
    expect(mergeWorkout3(workout([set(10)]), workout([set(20)]), workout([])).data.exercises[0].sets).toEqual([set(20)]);
    expect(mergeWorkout3(workout([set(10)]), workout([set(10)]), workout([])).data.exercises[0].sets).toEqual([]);
  });
  it('fusiona cabeceras y recalcula volumen incluidos drops', () => {
    const base = workout([set(10)]), mine = { ...base, notes: 'Mía', endTime: '12:00' };
    const theirs = { ...workout([{ ...set(20), drops: [set(5)] }]), notes: 'Suya', startTime: '09:00', totalVolume: 0 };
    expect(mergeWorkout3(base, mine, theirs).data).toMatchObject({ notes: 'Mía', startTime: '09:00', endTime: '12:00', totalVolume: 250 });
  });
  it('conserva ejercicios añadidos y solo borra ejercicios intactos', () => {
    const base = workout([set(10)]), empty = { ...base, exercises: [] };
    expect(mergeWorkout3(base, empty, base).data.exercises).toEqual([]);
    expect(mergeWorkout3(base, empty, workout([set(20)])).data.exercises[0].sets).toEqual([set(20)]);
    const mine = { ...base, exercises: [...base.exercises, { name: 'Remo', sets: [set(10)] }] };
    const theirs = { ...base, exercises: [...base.exercises, { name: 'Curl', sets: [set(20)] }] };
    expect(mergeWorkout3(base, mine, theirs).data.exercises.map(ex => ex.name)).toEqual(['Press', 'Remo', 'Curl']);
  });
  it('distingue apariciones repetidas del mismo ejercicio', () => {
    const base = { exercises: [{ name: 'Press', sets: [set(10)] }, { name: 'Press', sets: [set(20)] }] };
    const mine = copy(base), theirs = copy(base);
    mine.exercises[0].sets[0].weight = 15;
    theirs.exercises[1].sets[0].weight = 25;
    expect(mergeWorkout3(base, mine, theirs).data.exercises.map(ex => ex.sets[0].weight)).toEqual([15, 25]);
  });
  it('compara timestamps serializados sin perder nanosegundos y copia la base', () => {
    const original = { ...workout([set(10)]), updatedAt: { seconds: 1, nanoseconds: 2 } };
    const base = captureWorkoutBase(original);
    original.exercises[0].sets[0].weight = 99;
    expect(base.exercises[0].sets[0].weight).toBe(10);
    expect(sameWorkoutVersion(base.updatedAt, { seconds: 1, nanoseconds: 2 })).toBe(true);
    expect(sameWorkoutVersion(base.updatedAt, { seconds: 1, nanoseconds: 3 })).toBe(false);
    expect(sameWorkoutVersion(undefined, undefined)).toBe(true);
  });
});
