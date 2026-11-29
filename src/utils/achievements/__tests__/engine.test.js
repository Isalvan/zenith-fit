import { describe, it, expect } from 'vitest';
import { evaluateAchievements, getUnseenLevels, mergeSeen } from '../engine';
import { ACHIEVEMENTS } from '../catalog';

const NOW = new Date('2026-10-21T10:00:00Z');

const set = (weight, reps, setType = 'R', extra = {}) => ({ weight, reps, setType, setKind: 'normal', ...extra });
const exercise = (name, sets, exerciseId) => ({ name, exerciseId, sets });
const strength = (iso, exercises, extra = {}) => ({
  id: `w-${iso}`, sessionType: 'strength', date: new Date(iso), createdAt: new Date(iso), exercises, ...extra,
});
const cardio = (iso, cardioStats, extra = {}) => ({
  id: `c-${iso}`, sessionType: 'cardio', date: new Date(iso), createdAt: new Date(iso), cardioStats, ...extra,
});
const addDays = (id, days) => new Date(Date.parse(`${id}T00:00:00Z`) + days * 86400000).toISOString().slice(0, 10);
// Plan de lunes, miércoles y viernes (o los días indicados: 0 = domingo)
const plan = (days = [1, 3, 5], extra = {}) => ({
  weeksCount: 1, startDate: '2026-08-03', manualActiveWeek: null,
  weeks: { 0: { ...Object.fromEntries(days.map((d) => [d, 'r'])), ...extra } },
});
// Entrenos de fuerza en los primeros `count` días alternos de la semana que empieza en `monday`
const trainWeek = (monday, count = 3) => Array.from({ length: count }, (_, i) => strength(`${addDays(monday, i * 2)}T08:00:00Z`, []));
// Sesión con `kg` de volumen exacto en series efectivas de 100 kg × 10
const volumeSession = (iso, kg) => strength(iso, [exercise('Press de banca', Array.from({ length: kg / 1000 }, () => set(100, 10)))]);

const evaluate = (input) => evaluateAchievements({ now: NOW, ...input });
const levelOf = (result, id) => result.achievements[id].level;

describe('evaluateAchievements', () => {
  it('incluye 33 logros del catálogo', () => {
    const result = evaluate({});
    expect(result.list).toHaveLength(33);
    expect(result.summary).toMatchObject({ unlocked: 0, total: 33 });
    expect(ACHIEVEMENTS.some((a) => a.id === 'maestro_de_la_descarga')).toBe(true);
  });

  describe('Constancia', () => {
    it('cuenta semanas de descarga cerradas con la cuota reducida (la mitad, redondeando hacia arriba)', () => {
      const value = (input) => evaluate(input).achievements.maestro_de_la_descarga.value;
      const deload = plan([1, 2, 3, 4, 5], { deload: true });
      expect(value({ weeklyPlan: deload, workouts: trainWeek('2026-10-05', 3) })).toBe(1);
      expect(value({ weeklyPlan: deload, workouts: trainWeek('2026-10-05', 2) })).toBe(0);
      expect(value({ weeklyPlan: plan([1, 2, 3, 4, 5]), workouts: trainWeek('2026-10-05', 3) })).toBe(0);
      // Las protecciones salvan la semana, pero no sustituyen las sesiones de descarga
      expect(value({ weeklyPlan: deload, workouts: trainWeek('2026-10-05', 2), protections: [{ date: '2026-10-10' }] })).toBe(0);
      expect(value({ weeklyPlan: deload, workouts: trainWeek('2026-10-05', 3), now: new Date('2026-10-11T10:00:00Z') })).toBe(0);
    });
    it('cuenta sesiones de fuerza y cardio con la fecha del nivel', () => {
      const workouts = Array.from({ length: 25 }, (_, i) => {
        const iso = new Date(Date.parse('2026-08-01T09:00:00Z') + i * 86400000).toISOString();
        return i % 2 ? cardio(iso, { duration: 30 }) : strength(iso, []);
      });
      const result = evaluate({ workouts });
      expect(result.achievements.disciplina_de_acero).toMatchObject({ level: 1, value: 25, target: 75, levelDates: ['2026-08-25'] });
    });

    it('calcula la racha de semanas que cumplen el plan, sin contar la semana en curso', () => {
      const weeks = ['2026-09-07', '2026-09-14', '2026-09-21', '2026-09-28'];
      const workouts = weeks.flatMap((w) => trainWeek(w));
      const fire = (input) => evaluate({ weeklyPlan: plan(), ...input }).achievements.fuego_semanal;
      expect(fire({ workouts })).toMatchObject({ level: 1, value: 4, levelDates: ['2026-10-04'] });
      expect(fire({ workouts: [...workouts, ...trainWeek('2026-10-05', 1)] }).value).toBe(4);
      expect(fire({ workouts: [...trainWeek(weeks[0]), ...trainWeek(weeks[1], 2), ...trainWeek(weeks[2]), ...trainWeek(weeks[3])] }).value).toBe(2);
      expect(fire({ workouts: trainWeek('2026-10-19') }).value).toBe(0);
      expect(evaluate({ workouts }).achievements.fuego_semanal.value).toBe(0);
    });

    it('el cardio no cubre la cuota y las protecciones sí, salvo el día que ya se entrenó', () => {
      const workouts = trainWeek('2026-10-12', 2);
      const result = (extra) => evaluate({ weeklyPlan: plan(), workouts, ...extra }).achievements;
      expect(result({ workouts: [...workouts, cardio('2026-10-16T08:00:00Z', { duration: 30 })] }).fuego_semanal.value).toBe(0);
      expect(result({ protections: [{ date: '2026-10-12' }] }).fuego_semanal.value).toBe(0);
      const shielded = result({ protections: [{ date: '2026-10-15' }, { date: '2026-10-16' }] });
      expect(shielded.fuego_semanal.value).toBe(1);
      // Solo cuentan los días que hacían falta para llegar a la cuota
      expect(shielded.escudo_tactico.value).toBe(1);
    });

    it('usa la versión del plan vigente en cada semana', () => {
      const workouts = [...trainWeek('2026-09-28', 2), ...trainWeek('2026-10-05', 2), ...trainWeek('2026-10-12', 3)];
      const planVersions = [
        { id: '2026-10-12', ...plan([1, 3, 5]) },
        { id: '1970-01-05', ...plan([1, 3]) },
      ];
      const value = (input) => evaluate({ workouts, ...input }).achievements.fuego_semanal.value;
      expect(value({ weeklyPlan: plan([1, 3, 5]), planVersions })).toBe(3);
      expect(value({ weeklyPlan: plan([1, 3, 5]) })).toBe(1);
      // Antes de que empiece el plan no hay semanas que cumplir
      expect(value({ weeklyPlan: { ...plan([1, 3]), startDate: '2026-10-12' } })).toBe(1);
    });

    it('mide la mayor racha de pesajes consecutivos', () => {
      const weightLogs = ['2026-09-01', '2026-09-02', '2026-09-04', '2026-09-05', '2026-09-06', '2026-09-07', '2026-09-08', '2026-09-09', '2026-09-10']
        .map((date) => ({ id: date, date, weight: 80 }));
      const result = evaluate({ weightLogs });
      expect(result.achievements.bascula_implacable).toMatchObject({ level: 1, value: 7, levelDates: ['2026-09-10'] });
    });

    it('cuenta las semanas en que se igualan los días del plan', () => {
      const habit = (workouts) => evaluate({ workouts, weeklyPlan: plan() }).achievements.arquitecto_del_habito.value;
      expect(habit(trainWeek('2026-09-07'))).toBe(1);
      expect(habit(trainWeek('2026-09-07', 2))).toBe(0);
    });
  });

  describe('Fuerza', () => {
    it('solo usa series efectivas (sin calentamiento) del ejercicio correcto', () => {
      const workouts = [strength('2026-09-01T08:00:00Z', [
        exercise('PRESS DE BANCA', [set(120, 3, 'W'), set(92, 5), set(95, 0)], 'bench-press'),
        exercise('Press de banca inclinado', [set(115, 5)]),
      ])];
      const result = evaluate({ workouts });
      expect(result.achievements.trono_de_banca).toMatchObject({ level: 2, value: 92, target: 110 });
    });

    it('desbloquea dominadas por repeticiones corporales o por lastre', () => {
      const byReps = evaluate({ workouts: [strength('2026-09-01T08:00:00Z', [exercise('Dominadas', [set(0, 15)])])] });
      expect(levelOf(byReps, 'gravedad_cero')).toBe(2);
      const byLoad = evaluate({ workouts: [strength('2026-09-01T08:00:00Z', [exercise('Dominadas', [set(0, 9), set(35, 3)])])] });
      expect(levelOf(byLoad, 'gravedad_cero')).toBe(3);
      expect(byLoad.achievements.gravedad_cero).toMatchObject({ current: 35, target: 50, unit: 'kg' });
    });
  });

  describe('Volumen', () => {
    it('agrupa la semana por la fecha efectiva en Madrid', () => {
      // 22:30 UTC del domingo 11 es ya lunes 12 en Madrid: misma semana que el entreno del martes
      const sundayUtc = volumeSession('2026-10-11T22:30:00Z', 15000);
      const tuesday = volumeSession('2026-10-13T10:00:00Z', 15000);
      const result = evaluate({ workouts: [sundayUtc, tuesday] });
      expect(result.achievements.semana_de_acero).toMatchObject({ level: 1, value: 30000, levelDates: ['2026-10-13'] });
      // Tampoco es fin de semana en Madrid
      expect(result.achievements.guerrero_del_fin_de_semana.value).toBe(0);
    });

    it('usa date antes que createdAt como fecha efectiva', () => {
      const a = { ...volumeSession('2026-10-05T10:00:00Z', 15000), createdAt: new Date('2026-10-14T10:00:00Z') };
      const b = volumeSession('2026-10-13T10:00:00Z', 15000);
      expect(evaluate({ workouts: [a, b] }).achievements.semana_de_acero.value).toBe(15000);
    });

    it('acumula tonelaje y series de por vida', () => {
      const workouts = Array.from({ length: 10 }, (_, i) => volumeSession(`2026-09-${String(i + 1).padStart(2, '0')}T08:00:00Z`, 10000));
      const result = evaluate({ workouts });
      expect(result.achievements.tonelaje_titanico).toMatchObject({ level: 1, value: 100000 });
      expect(result.achievements.leviatan_del_volumen.level).toBe(2);
      expect(result.achievements.forja_milenaria.value).toBe(100);
    });
  });

  describe('Cardio', () => {
    it('toma la distancia máxima y exige pulso para la zona aeróbica', () => {
      const workouts = [
        cardio('2026-09-01T08:00:00Z', { distance: 21.1, duration: 120, heartRate: 100 }),
        cardio('2026-09-05T08:00:00Z', { distance: 8, duration: 80, heartRate: 140 }),
      ];
      const result = evaluate({ workouts });
      expect(result.achievements.devorador_de_asfalto).toMatchObject({ level: 3, value: 21.1 });
      expect(result.achievements.zona_aerobica_prolongada).toMatchObject({ level: 2, value: 80 });
    });
  });

  describe('Récords', () => {
    it('cuenta PRs por ejercicio y sesión, y la tormenta de PRs', () => {
      const workouts = [
        strength('2026-09-01T08:00:00Z', [exercise('Press de banca', [set(80, 5)]), exercise('Sentadilla', [set(100, 5)])]),
        strength('2026-09-03T08:00:00Z', [exercise('Press de banca', [set(82.5, 5), set(85, 5)]), exercise('Sentadilla', [set(105, 5)])]),
        strength('2026-09-05T08:00:00Z', [exercise('Press de banca', [set(70, 5)])]),
        ...[87.5, 90, 92.5].map((kg, i) => strength(`2026-09-1${i}T08:00:00Z`, [exercise('Press de banca', [set(kg, 5)])])),
      ];
      const result = evaluate({ workouts });
      expect(result.achievements.cazador_de_records).toMatchObject({ level: 1, value: 5, levelDates: ['2026-09-12'] });
      expect(result.achievements.tormenta_de_prs).toMatchObject({ level: 1, value: 2 });
      // 1RM de 92.5×5 frente a 80×5: +15,6 %
      expect(result.achievements.progresion_exponencial.level).toBe(1);
    });

    it('compara con el pesaje más cercano para la fuerza relativa', () => {
      const workouts = [strength('2026-09-10T08:00:00Z', [exercise('Sentadilla', [set(120, 3)])])];
      const weightLogs = [{ date: '2026-08-01', weight: 100 }, { date: '2026-09-09', weight: 80 }];
      const result = evaluate({ workouts, weightLogs });
      expect(result.achievements.fuerza_relativa_titan).toMatchObject({ level: 2, current: 1.5, target: 1.8, unit: '×' });
    });
  });

  describe('Curiosos y secretos', () => {
    it('cuenta noches, dropsets profundos y sesiones relámpago', () => {
      const deepDrop = { ...set(60, 8), setKind: 'dropset', drops: [{ weight: 50, reps: 6 }, { weight: 40, reps: 6 }, { weight: 30, reps: 6 }] };
      const workouts = Array.from({ length: 5 }, (_, i) => strength(`2026-09-0${i + 1}T19:30:00Z`, [
        exercise('Curl', [deepDrop, ...Array.from({ length: 11 }, () => set(20, 10, 'F'))]),
      ], { startTime: '21:30', endTime: '22:10' }));
      const result = evaluate({ workouts });
      expect(result.achievements.guardia_nocturna).toMatchObject({ level: 1, value: 5 });
      expect(result.achievements.vacio_muscular.level).toBe(2);
      expect(result.achievements.sesion_relampago).toMatchObject({ level: 2, value: 5 });
      expect(result.achievements.al_limite_del_fallo).toMatchObject({ level: 2, value: 55 });
    });
  });

  describe('Árbol', () => {
    it('desbloquea nodos según los niveles y respeta el orden de la rama', () => {
      const workouts = Array.from({ length: 25 }, (_, i) => volumeSession(new Date(Date.parse('2026-08-01T09:00:00Z') + i * 86400000).toISOString(), 5000));
      const { tree } = evaluate({ workouts });
      const node = (id) => tree.nodes.find((n) => n.id === id);
      expect(node('T1').unlocked).toBe(true);
      expect(node('T2').unlocked).toBe(false);
      expect(node('T2').requirements[0]).toEqual({ text: 'Nodo previo: Iniciado del Hierro', met: true });
      expect(node('APEX').unlocked).toBe(false);
      expect(tree.unlockedCount).toBe(1);
    });
  });

  describe('recalcular no pierde nada', () => {
    const history = [
      ...Array.from({ length: 30 }, (_, i) => volumeSession(new Date(Date.parse('2026-07-01T07:00:00Z') + i * 2 * 86400000).toISOString(), 6000)),
      cardio('2026-09-01T08:00:00Z', { distance: 12, duration: 70, heartRate: 150, calories: 650, steps: 12000 }),
    ];

    it('es determinista e independiente del orden de entrada', () => {
      const first = evaluate({ workouts: history });
      const again = evaluate({ workouts: [...history].reverse() });
      expect(again).toEqual(first);
    });

    it('añadir historial posterior nunca baja niveles ni cambia sus fechas', () => {
      const before = evaluate({ workouts: history });
      const later = [
        ...history,
        strength('2026-10-15T08:00:00Z', [exercise('Press de banca', [set(20, 5)])]),
        cardio('2026-10-16T08:00:00Z', { distance: 2, duration: 10 }),
      ];
      const after = evaluate({ workouts: later });
      before.list.forEach((r) => {
        expect(after.achievements[r.id].level).toBeGreaterThanOrEqual(r.level);
        expect(after.achievements[r.id].levelDates.slice(0, r.level)).toEqual(r.levelDates);
      });
    });

    it('una semana sin cumplir no borra la racha ya conseguida', () => {
      const workouts = ['2026-08-31', '2026-09-07', '2026-09-14', '2026-09-21'].flatMap((w) => trainWeek(w));
      const failed = [...workouts, ...trainWeek('2026-09-28', 1)];
      const fire = (list) => evaluate({ weeklyPlan: plan(), workouts: list }).achievements.fuego_semanal;
      expect(fire(failed)).toEqual(fire(workouts));
    });
  });
});

describe('niveles vistos', () => {
  it('detecta solo los niveles por encima de lo ya visto y nunca baja lo visto', () => {
    const result = evaluate({ workouts: [strength('2026-09-01T08:00:00Z', [exercise('Press de banca', [set(92, 5)])])] });
    expect(getUnseenLevels(result, {})).toEqual([{ id: 'trono_de_banca', level: 2, previousLevel: 0 }]);
    expect(getUnseenLevels(result, { trono_de_banca: 1 })).toEqual([{ id: 'trono_de_banca', level: 2, previousLevel: 1 }]);
    expect(getUnseenLevels(result, { trono_de_banca: 2 })).toEqual([]);
    expect(mergeSeen({ trono_de_banca: 3, desconocido: 2 }, result)).toEqual({ trono_de_banca: 3 });
  });
});
