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
const day = (date, status, extra = {}) => ({ id: date, date, status, amount: status === 'MULTADO' ? 10 : 0, refundedAmount: null, ...extra });
// Días de plan lunes, miércoles y viernes de la semana que empieza en `monday`
const planWeek = (monday, status = 'COMPLETADO') => [0, 2, 4].map((offset) => {
  const date = new Date(Date.parse(`${monday}T00:00:00Z`) + offset * 86400000).toISOString().slice(0, 10);
  return day(date, status);
});
// Sesión con `kg` de volumen exacto en series efectivas de 100 kg × 10
const volumeSession = (iso, kg) => strength(iso, [exercise('Press de banca', Array.from({ length: kg / 1000 }, () => set(100, 10)))]);

const evaluate = (input) => evaluateAchievements({ now: NOW, ...input });
const levelOf = (result, id) => result.achievements[id].level;

describe('evaluateAchievements', () => {
  it('incluye 37 logros del catálogo', () => {
    const result = evaluate({});
    expect(result.list).toHaveLength(37);
    expect(result.summary).toMatchObject({ unlocked: 0, total: 37 });
    expect(ACHIEVEMENTS.some((a) => a.id === 'maestro_de_la_descarga')).toBe(true);
  });

  describe('Constancia', () => {
    it('cuenta descargas auditadas con la cuota reducida y sin multas', () => {
      const descarga = ['2026-10-05', '2026-10-06', '2026-10-07', '2026-10-08']
        .map((date, i) => day(date, i < 2 ? 'COMPLETADO' : 'PROTEGIDO', { deload: true, weeklyTarget: 2 }));
      expect(evaluate({ penaltyDays: descarga }).achievements.maestro_de_la_descarga.value).toBe(1);
      expect(evaluate({ penaltyDays: descarga.slice(0, 1).concat(descarga.slice(2)) }).achievements.maestro_de_la_descarga.value).toBe(0);
      expect(evaluate({ penaltyDays: descarga.slice(0, 1) }).achievements.maestro_de_la_descarga.value).toBe(0);
      expect(evaluate({ penaltyDays: [...descarga, day('2026-10-09', 'MULTADO')] }).achievements.maestro_de_la_descarga.value).toBe(0);
      expect(evaluate({ penaltyDays: descarga, now: new Date('2026-10-09') }).achievements.maestro_de_la_descarga.value).toBe(0);
    });
    it('cuenta sesiones de fuerza y cardio con la fecha del nivel', () => {
      const workouts = Array.from({ length: 25 }, (_, i) => {
        const iso = new Date(Date.parse('2026-08-01T09:00:00Z') + i * 86400000).toISOString();
        return i % 2 ? cardio(iso, { duration: 30 }) : strength(iso, []);
      });
      const result = evaluate({ workouts });
      expect(result.achievements.disciplina_de_acero).toMatchObject({ level: 1, value: 25, target: 75, levelDates: ['2026-08-25'] });
    });

    it('calcula la racha de semanas limpias desde los días auditados', () => {
      const penaltyDays = ['2026-09-07', '2026-09-14', '2026-09-21', '2026-09-28'].flatMap((w) => planWeek(w));
      const result = evaluate({ penaltyDays });
      expect(result.achievements.fuego_semanal).toMatchObject({ level: 1, value: 4, levelDates: ['2026-10-04'] });
    });

    it('mide la mayor racha de pesajes consecutivos', () => {
      const weightLogs = ['2026-09-01', '2026-09-02', '2026-09-04', '2026-09-05', '2026-09-06', '2026-09-07', '2026-09-08', '2026-09-09', '2026-09-10']
        .map((date) => ({ id: date, date, weight: 80 }));
      const result = evaluate({ weightLogs });
      expect(result.achievements.bascula_implacable).toMatchObject({ level: 1, value: 7, levelDates: ['2026-09-10'] });
    });

    it('cuenta las semanas en que se igualan los días del plan', () => {
      const penaltyDays = planWeek('2026-09-07');
      const workouts = ['2026-09-07T08:00:00Z', '2026-09-09T08:00:00Z', '2026-09-12T08:00:00Z'].map((iso) => strength(iso, []));
      expect(evaluate({ workouts, penaltyDays }).achievements.arquitecto_del_habito.value).toBe(1);
      expect(evaluate({ workouts: workouts.slice(0, 2), penaltyDays }).achievements.arquitecto_del_habito.value).toBe(0);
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

  describe('Multas', () => {
    const penaltyStatus = { penaltyAmount: 10 };
    const penaltyDays = [
      ...['2026-08-31', '2026-09-07', '2026-09-14', '2026-09-21'].flatMap((w) => planWeek(w)),
      ...planWeek('2026-09-28', 'MULTADO'),
      ...planWeek('2026-10-05'),
      // Multa devuelta por protección: cuenta como día protegido y a 0 €
      day('2026-10-12', 'PROTEGIDO', { amount: 10, refundedAmount: 10 }), day('2026-10-14', 'GRACIA'), day('2026-10-16', 'COMPLETADO'),
    ];

    it('calcula redenciones, recompensas, escudos y dinero salvado', () => {
      const result = evaluate({ penaltyStatus, penaltyDays });
      expect(result.achievements.redencion_de_hierro).toMatchObject({ level: 1, value: 1, levelDates: ['2026-10-11'] });
      expect(result.achievements.recompensa_suprema).toMatchObject({ level: 1, value: 1, levelDates: ['2026-09-27'] });
      expect(result.achievements.billetera_blindada.value).toBe(4);
      expect(result.achievements.escudo_tactico).toMatchObject({ level: 1, value: 2 });
      // 18 días cumplidos o protegidos × 10 €
      expect(result.achievements.capital_salvado).toMatchObject({ level: 1, value: 180 });
    });

    it('redención: semana fallida seguida inmediatamente de una semana cerrada limpia', () => {
      const redemption = (days) => evaluate({ penaltyStatus, penaltyDays: days }).achievements.redencion_de_hierro;
      // Tres redenciones: nivel II con la fecha del domingo de la semana limpia
      const three = [
        ...planWeek('2026-08-03', 'MULTADO'), ...planWeek('2026-08-10'),
        ...planWeek('2026-08-17', 'MULTADO'), ...planWeek('2026-08-24'),
        ...planWeek('2026-08-31', 'MULTADO'), ...planWeek('2026-09-07'),
      ];
      expect(redemption(three)).toMatchObject({ level: 2, value: 3, levelDates: ['2026-08-16', '2026-09-13'], target: 5 });
      // Una semana neutra (sin días auditados) en medio rompe el «inmediatamente»
      expect(redemption([...planWeek('2026-09-07', 'MULTADO'), ...planWeek('2026-09-21')]).value).toBe(0);
      // Dos semanas fallidas seguidas no redimen; la limpia posterior sí
      expect(redemption([...planWeek('2026-09-07', 'MULTADO'), ...planWeek('2026-09-14', 'MULTADO'), ...planWeek('2026-09-21')]).value).toBe(1);
      // Un solo día multado basta para que la semana siguiente no sea limpia
      const dirty = [...planWeek('2026-09-07', 'MULTADO'), day('2026-09-14', 'COMPLETADO'), day('2026-09-16', 'MULTADO')];
      expect(redemption(dirty).value).toBe(0);
      // Una semana limpia que aún no está cerrada (la del lunes 19) no cuenta todavía
      expect(redemption([...planWeek('2026-10-12', 'MULTADO'), day('2026-10-19', 'COMPLETADO')]).value).toBe(0);
    });

    it('lee los campos nuevos del worker y trata su ausencia como 0', () => {
      const withWorker = evaluate({ penaltyStatus: { ...penaltyStatus, cleanWeeksStreak: 12, rewardsTotal: 60, protectedAmountYear: 350 }, penaltyDays });
      expect(withWorker.achievements.fuego_semanal).toMatchObject({ level: 2, levelDates: ['2026-09-27', null] });
      expect(withWorker.achievements.recompensa_suprema.level).toBe(2);
      expect(withWorker.achievements.capital_salvado.level).toBe(2);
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

    it('una semana con multa no borra la racha ya conseguida', () => {
      const clean = ['2026-08-31', '2026-09-07', '2026-09-14', '2026-09-21'].flatMap((w) => planWeek(w));
      const fined = [...clean, ...planWeek('2026-09-28', 'MULTADO')];
      expect(evaluate({ penaltyDays: fined }).achievements.fuego_semanal).toEqual(evaluate({ penaltyDays: clean }).achievements.fuego_semanal);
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
