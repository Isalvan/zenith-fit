import { describe, expect, it } from 'vitest';
import { getWorkoutDate } from '../workoutDate';

describe('getWorkoutDate', () => {
  const fallback = new Date('2026-01-01T12:00:00Z');
  const effectiveDate = new Date('2026-10-08T10:30:00Z');

  it.each([
    ['Timestamp', { toDate: () => effectiveDate }],
    ['Date', effectiveDate],
    ['milisegundos', effectiveDate.getTime()],
    ['ISO', effectiveDate.toISOString()]
  ])('acepta %s en date y createdAt', (_format, value) => {
    expect(getWorkoutDate({ date: value }, fallback)).toEqual(effectiveDate);
    expect(getWorkoutDate({ createdAt: value }, fallback)).toEqual(effectiveDate);
  });

  it('prioriza date sobre createdAt y fallback', () => {
    expect(getWorkoutDate({ date: effectiveDate, createdAt: fallback }, new Date(0))).toEqual(effectiveDate);
  });

  it('usa createdAt si date no es válida', () => {
    expect(getWorkoutDate({ date: 'inválida', createdAt: effectiveDate }, fallback)).toEqual(effectiveDate);
    expect(getWorkoutDate({ date: null, createdAt: 0 }, fallback)).toEqual(new Date(0));
  });

  it.each([undefined, null, 'inválida', '', new Date(NaN), NaN, Infinity, {}, { toDate: () => new Date(NaN) }, { toDate: () => { throw new Error('fecha'); } }])(
    'usa fallback si ninguna fecha es válida (%s)', (value) => {
      expect(getWorkoutDate({ date: value, createdAt: value }, fallback)).toEqual(fallback);
    }
  );

  it('nunca devuelve una fecha inválida, incluso con fallback inválido', () => {
    expect(Number.isNaN(getWorkoutDate(null, new Date(NaN)).getTime())).toBe(false);
    expect(Number.isNaN(getWorkoutDate().getTime())).toBe(false);
  });
});
