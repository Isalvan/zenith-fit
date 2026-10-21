import { describe, expect, it } from 'vitest';
import { formatRest, getRecommendedRest, normalizeRestConfig, parseRestInputs, REST_ADJUST_STEP, REST_MAX_SECONDS, REST_MIN_TARGET } from '../restTimer';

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

  describe('descanso por tipo de serie', () => {
    const routineRest = { W: 40, R: 100, F: 200 };
    const libraryRest = { W: 50, R: 110, F: 210 };

    it('prioriza restSeconds, luego la rutina, luego la biblioteca y luego los valores base', () => {
      expect(getRecommendedRest({ restSeconds: 90 }, { setType: 'F' }, { routineRest, libraryRest })).toBe(90);
      expect(getRecommendedRest({}, { setType: 'W' }, { routineRest, libraryRest })).toBe(40);
      expect(getRecommendedRest({}, { setType: 'R' }, { routineRest, libraryRest })).toBe(100);
      expect(getRecommendedRest({}, { setType: 'F' }, { routineRest, libraryRest })).toBe(200);
      expect(getRecommendedRest({}, { setType: 'W' }, { libraryRest })).toBe(50);
      expect(getRecommendedRest({}, { setType: 'F' }, { routineRest: { R: 100 }, libraryRest })).toBe(210);
      expect(getRecommendedRest({}, { setType: 'F' }, { routineRest: {}, libraryRest: {} })).toBe(120);
      expect(getRecommendedRest({}, { setType: 'W' })).toBe(60);
    });

    it('un dropset usa el valor de su tipo (R o F) cuando hay configuración', () => {
      expect(getRecommendedRest({}, { setKind: 'dropset', setType: 'R' }, { routineRest })).toBe(100);
      expect(getRecommendedRest({}, { setKind: 'dropset', setType: 'F' }, { libraryRest })).toBe(210);
      expect(getRecommendedRest({}, { setKind: 'dropset', setType: 'R' }, { libraryRest: { W: 50 } })).toBe(150);
      expect(getRecommendedRest({}, { setKind: 'dropset' })).toBe(150);
    });

    it('ignora valores fuera de 15 a 600', () => {
      expect(normalizeRestConfig({ W: 14, R: 601, F: 'x' })).toEqual({});
      expect(getRecommendedRest({}, { setType: 'R' }, { routineRest: { R: 10 }, libraryRest: { R: 75 } })).toBe(75);
    });

    it('valida los campos del formulario', () => {
      expect(parseRestInputs({ W: '', R: '90', F: '' })).toEqual({ rest: { R: 90 } });
      expect(parseRestInputs({})).toEqual({ rest: null });
      expect(parseRestInputs({ R: '5' }).error).toMatch(/15 y 600/);
    });
  });

  it.each([[0, '0:00'], [9, '0:09'], [60, '1:00'], [102, '1:42'], [600, '10:00']])('formatea %i segundos', (seconds, expected) => {
    expect(formatRest(seconds)).toBe(expected);
  });

  it('exporta los límites compartidos', () => {
    expect([REST_MAX_SECONDS, REST_ADJUST_STEP, REST_MIN_TARGET]).toEqual([600, 15, 15]);
  });
});
