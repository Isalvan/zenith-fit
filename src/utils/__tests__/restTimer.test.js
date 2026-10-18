import { describe, expect, it } from 'vitest';
import { formatRest, getRecommendedRest, REST_ADJUST_STEP, REST_MAX_SECONDS, REST_MIN_TARGET } from '../restTimer';

describe('descanso recomendado', () => {
  it.each([
    [{ restSeconds: '90' }, { setType: 'W', setKind: 'dropset' }, 90],
    [{}, { setType: 'W', setKind: 'dropset' }, 60],
    [{}, { setKind: 'dropset' }, 150],
    [{ restSeconds: 0 }, {}, 120],
    [{ restSeconds: -1 }, {}, 120],
    [{ restSeconds: 'invalid' }, {}, 120],
    [undefined, undefined, 120]
  ])('aplica las prioridades para %j y %j', (exercise, set, expected) => {
    expect(getRecommendedRest(exercise, set)).toBe(expected);
  });

  it.each([[0, '0:00'], [9, '0:09'], [60, '1:00'], [102, '1:42'], [600, '10:00']])('formatea %i segundos', (seconds, expected) => {
    expect(formatRest(seconds)).toBe(expected);
  });

  it('exporta los límites compartidos', () => {
    expect([REST_MAX_SECONDS, REST_ADJUST_STEP, REST_MIN_TARGET]).toEqual([600, 15, 15]);
  });
});
