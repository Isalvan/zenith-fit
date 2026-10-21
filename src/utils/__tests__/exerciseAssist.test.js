import { describe, expect, it } from 'vitest';
import {
  applySuggestion,
  buildSetsFromLast,
  buildWarmupRamp,
  calculatePlates,
  compareWithLast,
  getNextFocus,
  getPRInfo,
  hasEnteredValues,
  suggestNextLoad
} from '../exerciseAssist';

const s = (weight, reps, extra = {}) => ({ weight, reps, rpe: '', setType: 'R', ...extra });

describe('#39 rellenar con la última vez', () => {
  it('copia peso, reps y tipo, pero no el RPE, y ajusta el número de series', () => {
    const out = buildSetsFromLast([s(60, 10, { setType: 'W', rpe: 5 }), s(80, 8, { rpe: 9 }), s(80, 7, { setType: 'F', rpe: 10 })]);
    expect(out).toHaveLength(3);
    expect(out.map((x) => [x.weight, x.reps, x.setType, x.rpe])).toEqual([
      [60, 10, 'W', ''],
      [80, 8, 'R', ''],
      [80, 7, 'F', '']
    ]);
    expect(new Set(out.map((x) => x.id)).size).toBe(3);
  });

  it('detecta si ya hay valores escritos', () => {
    expect(hasEnteredValues([s('', ''), s('', '')])).toBe(false);
    expect(hasEnteredValues([s('', ''), s(50, '')])).toBe(true);
    expect(hasEnteredValues([s('', ''), { ...s('', ''), drops: [{ weight: 40, reps: '' }] }])).toBe(true);
  });
});

describe('#40 diferencia con la última vez', () => {
  const last = [s(60, 10, { setType: 'W' }), s(80, 8)];
  it('compara solo series efectivas', () => {
    expect(compareWithLast([s(100, 5, { setType: 'W' })], last)).toBeNull();
    expect(compareWithLast([s(82.5, 6)], last)).toEqual({ tone: 'up', text: '+2,5 kg' });
    expect(compareWithLast([s(77.5, 8)], last)).toEqual({ tone: 'down', text: '−2,5 kg' });
  });
  it('a igual peso compara reps; igual da "="', () => {
    expect(compareWithLast([s(80, 9)], last)).toEqual({ tone: 'up', text: '+1 rep' });
    expect(compareWithLast([s(80, 6)], last)).toEqual({ tone: 'down', text: '−2 reps' });
    expect(compareWithLast([s(80, 8)], last)).toEqual({ tone: 'eq', text: '=' });
  });
  it('sin datos no hay etiqueta', () => {
    expect(compareWithLast([s('', '')], last)).toBeNull();
    expect(compareWithLast([s(80, 8)], [])).toBeNull();
  });
});

describe('#58 sugerencia de carga', () => {
  it('sube 2,5 kg si llegó al tope con RPE <= 8', () => {
    const r = suggestNextLoad([s(80, 10, { rpe: 7 })]);
    expect(r).toMatchObject({ weight: 82.5, reps: 10 });
    expect(r.reason).toBe('la última vez 80 × 10 a RPE 7');
  });
  it('usa el tope del objetivo cuando existe', () => {
    expect(suggestNextLoad([s(80, 8, { rpe: 8 })], { targetReps: 8 })).toMatchObject({ weight: 82.5, reps: 8 });
  });
  it('si no llegó al tope o el RPE es alto, mismo peso y +1 rep', () => {
    expect(suggestNextLoad([s(80, 9, { rpe: 7 })])).toMatchObject({ weight: 80, reps: 10 });
    expect(suggestNextLoad([s(80, 10, { rpe: 9 })])).toMatchObject({ weight: 80, reps: 11 });
    expect(suggestNextLoad([s(80, 10)])).toMatchObject({ weight: 80, reps: 11 });
  });
  it('con RIR convierte a RPE', () => {
    expect(suggestNextLoad([s(80, 10, { rpe: 2 })], { effortScale: 'RIR' })).toMatchObject({ weight: 82.5 });
    expect(suggestNextLoad([s(80, 10, { rpe: 1 })], { effortScale: 'RIR' })).toMatchObject({ weight: 80, reps: 11 });
  });
  it('ignora calentamientos y sin historial no propone', () => {
    expect(suggestNextLoad([s(100, 10, { setType: 'W', rpe: 5 })])).toBeNull();
  });
  it('rellena la siguiente serie vacía o añade una', () => {
    const sug = { weight: 82.5, reps: 10 };
    const sets = [s(80, 10), s('', ''), s('', '')];
    const out = applySuggestion(sets, sug);
    expect([out[1].weight, out[1].reps, out[2].weight]).toEqual([82.5, 10, '']);
    const full = applySuggestion([s(80, 10)], sug);
    expect(full).toHaveLength(2);
    expect(full[1].weight).toBe(82.5);
  });
});

describe('#50 detección de PR', () => {
  const history = [{ sets: [s(100, 5), s(60, 10, { setType: 'W' })] }, { sets: [s(90, 5)] }];
  it('detecta una marca que bate el 1RM histórico', () => {
    const info = getPRInfo(history, [s(102.5, 5)], 0);
    expect(info.text).toBe('NUEVO PR · 102,5 kg × 5 · +2,5 kg');
  });
  it('no cuenta calentamientos ni marcas iguales o inferiores', () => {
    expect(getPRInfo(history, [s(200, 5, { setType: 'W' })], 0)).toBeNull();
    expect(getPRInfo(history, [s(100, 5)], 0)).toBeNull();
    expect(getPRInfo(history, [s(95, 5)], 0)).toBeNull();
  });
  it('una marca con más reps al mismo peso también cuenta', () => {
    expect(getPRInfo(history, [s(100, 6)], 0).delta).toBe('+1 rep');
  });
  it('solo corona la primera serie que la bate hoy', () => {
    const sets = [s(105, 5), s(105, 5)];
    expect(getPRInfo(history, sets, 0)).not.toBeNull();
    expect(getPRInfo(history, sets, 1)).toBeNull();
  });
  it('sin historial no hay récord que batir', () => {
    expect(getPRInfo([], [s(100, 5)], 0)).toBeNull();
  });
});

describe('#53 discos y rampa', () => {
  it('reparte los discos por lado con barra de 20 kg', () => {
    const r = calculatePlates(100);
    expect(r.exact).toBe(true);
    expect(r.perSide).toEqual([{ plate: 25, count: 1 }, { plate: 15, count: 1 }]);
  });
  it('usa discos pequeños y la barra editable', () => {
    const r = calculatePlates(62.5, 15);
    expect(r.perSide).toEqual([{ plate: 20, count: 1 }, { plate: 2.5, count: 1 }, { plate: 1.25, count: 1 }]);
    expect(r.exact).toBe(true);
  });
  it('avisa si el peso no cuadra', () => {
    const r = calculatePlates(61);
    expect(r.exact).toBe(false);
    expect(r.achieved).toBe(60);
  });
  it('avisa si es menor que la barra', () => {
    expect(calculatePlates(10).belowBar).toBe(true);
  });
  it('rampa redondeada a 2,5 kg', () => {
    const ramp = buildWarmupRamp(100);
    expect(ramp.map((x) => [x.weight, x.reps, x.setType])).toEqual([
      [20, 10, 'W'],
      [40, 5, 'W'],
      [60, 3, 'W'],
      [80, 1, 'W']
    ]);
    expect(buildWarmupRamp(21.5).map((x) => x.weight)).toEqual([20]);
    expect(buildWarmupRamp(20)).toEqual([]);
  });
});

describe('#43 avance de foco', () => {
  it('peso -> reps -> RPE -> peso de la serie siguiente', () => {
    expect(getNextFocus('e', 0, 'weight', 3)).toEqual({ id: 'input-reps-e-0' });
    expect(getNextFocus('e', 0, 'reps', 3)).toEqual({ id: 'input-rpe-e-0' });
    expect(getNextFocus('e', 0, 'rpe', 3)).toEqual({ id: 'input-weight-e-1' });
  });
  it('tras el RPE de la última serie pide crear otra', () => {
    expect(getNextFocus('e', 2, 'rpe', 3)).toEqual({ addSet: true, id: 'input-weight-e-3' });
  });
  it('en rutinas solo hay RPE objetivo', () => {
    expect(getNextFocus('e', 0, 'rpe', 2, true)).toEqual({ id: 'input-rpe-e-1' });
  });
});
