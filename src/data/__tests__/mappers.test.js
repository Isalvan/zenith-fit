import { describe, expect, it } from 'vitest';
import {
  bodyWeightFromApi, bodyWeightToApi, cardioWorkoutToApi, exerciseFromApi, localIso, hhmm, planFromApi, planToApi,
  protectionFromApi, protectionToApi, routineFromApi, routineToApi, sessionInstants, settingsFromApi, settingsToApi,
  strengthWorkoutToApi, targetRepsToApi, workoutFromApi,
} from '../api/mappers';

const U = (n) => `0192${String(n).padStart(4, '0')}-0000-7000-8000-000000000000`;

describe('ejercicios', () => {
  it('los del sistema conservan su clave estable como id de la interfaz', () => {
    const ex = exerciseFromApi({ id: U(1), name: 'PRESS DE BANCA', muscle_code: 'chest', equipment_code: 'barbell', is_system: true, system_key: 'bench-press' });
    expect(ex).toMatchObject({ exerciseId: 'bench-press', docId: U(1), muscle: 'PECHO', type: 'BARRA' });
  });
  it('los propios usan el UUID', () => {
    expect(exerciseFromApi({ id: U(2), name: 'X', muscle_code: 'core', equipment_code: 'other', is_system: false }).exerciseId).toBe(U(2));
  });
});

// Las horas son del reloj del dispositivo: las expectativas se construyen igual, sin fijar zona.
const at = (y, mo, d, h, mi, s = 0) => new Date(y, mo - 1, d, h, mi, s).toISOString();

describe('horas del dispositivo', () => {
  it('convierte fecha y hora local a instante', () => {
    expect(localIso('2026-01-15', '10:30')).toBe(at(2026, 1, 15, 10, 30));
    expect(localIso('2026-07-15', '10:30:05')).toBe(at(2026, 7, 15, 10, 30, 5));
    expect(hhmm(at(2026, 7, 15, 10, 30))).toBe('10:30');
  });
  it('una sesión que cruza la medianoche acaba al día siguiente', () => {
    const { startedAt, completedAt } = sessionInstants({ date: new Date(2026, 2, 10, 20, 0), startTime: '23:30', endTime: '00:45' });
    expect(startedAt).toBe(at(2026, 3, 10, 23, 30));
    expect(completedAt).toBe(at(2026, 3, 11, 0, 45));
  });
});

describe('ajustes', () => {
  it('traduce solo lo que la API conoce (también el aviso de descanso)', () => {
    const body = settingsToApi({ height: '178,5', birthDate: '', effortScale: 'RIR', availableDays: [1, 1, 3, 9], weeklyTarget: 3, restPushEnabled: true, notificationEnabled: true });
    expect(body).toEqual({ height_cm: 178.5, birth_date: null, effort_scale: 'rir', available_days: [1, 3], weekly_workout_goal: 3, internal_reminders_enabled: true, rest_push_enabled: true });
  });
  it('vuelve a la forma de Firestore', () => {
    expect(settingsFromApi({ effort_scale: 'rpe', available_days: [1, 2], weekly_workout_goal: 2, target_weight_kg: 75 }))
      .toMatchObject({ effortScale: 'RPE', availableDays: [1, 2], weeklyTarget: 2, targetWeight: 75 });
  });
});

describe('peso corporal', () => {
  it('ida y vuelta', () => {
    expect(bodyWeightToApi({ date: '2026-10-14', weight: '78,04', note: ' ayunas ', time: '07:15' }))
      .toEqual({ weight_kg: 78.04, note: 'ayunas', measured_at: at(2026, 10, 14, 7, 15) });
    expect(bodyWeightFromApi({ id: U(3), log_date: '2026-10-14', weight_kg: 78, note: null, measured_at: at(2026, 10, 14, 7, 15) }))
      .toMatchObject({ id: '2026-10-14', weight: 78, time: '07:15', note: '' });
  });
});

describe('justificantes', () => {
  it('una lesión viaja con su motivo y su zona, y vuelve igual', () => {
    const body = protectionToApi({ reason: 'injury', zone: ' hombro ', notes: 'reposo' });
    expect(body).toEqual({ reason: 'injury', notes: 'reposo', zone: 'hombro' });
    expect(protectionFromApi({ id: U(4), date: '2026-10-13', ...body })).toMatchObject({ reason: 'injury', zone: 'hombro', notes: 'reposo' });
  });
  it('vaciar la nota la borra y la zona solo viaja con lesión', () => {
    expect(protectionToApi({ reason: 'sick', notes: '  ', zone: 'rodilla' })).toEqual({ reason: 'sick', notes: null, zone: null });
  });
});

describe('rutinas', () => {
  const apiRoutine = {
    id: U(10), name: 'Torso', notes: null, is_active: true, version: 3,
    slots: [{
      id: U(11), position: 0, notes: null,
      options: [
        { id: U(12), position: 1, exercise: { id: U(2), name: 'PRESS INCLINADO', muscle_code: 'chest', equipment_code: 'dumbbell', is_system: true } },
        { id: U(13), position: 0, exercise: { id: U(1), name: 'PRESS DE BANCA', muscle_code: 'chest', equipment_code: 'barbell', is_system: true } },
      ],
      sets: [
        { id: U(14), position: 0, set_type: 'W', set_kind: 'normal', planned_drops: 0, target_weight_kg: 40, target_reps: 10, target_rpe: null, rest_seconds: 60 },
        { id: U(15), position: 1, set_type: 'F', set_kind: 'dropset', planned_drops: 2, target_weight_kg: 70, target_reps: 8, target_rpe: 10, rest_seconds: 120 },
      ],
    }],
  };
  // En el catálogo compacto de la rutina no viene system_key: el id es el UUID.
  it('convierte huecos y opciones en ejercicio principal + alternativas', () => {
    const r = routineFromApi(apiRoutine);
    expect(r.version).toBe(3);
    expect(r.exercises[0]).toMatchObject({ name: 'PRESS DE BANCA', mainName: 'PRESS DE BANCA', alternatives: [{ name: 'PRESS INCLINADO' }] });
    expect(r.exercises[0].sets[1]).toMatchObject({ setKind: 'dropset', setType: 'F', weight: 70, reps: 8, targetRpe: 10 });
    expect(r.exercises[0].sets[1].drops).toHaveLength(2);
    expect(r.rest).toEqual({ W: 60, F: 120 });
  });
  it('vuelve al cuerpo de la API con versión, ids y descanso por tipo', () => {
    const front = routineFromApi(apiRoutine);
    const ids = { 'PRESS DE BANCA': U(1), 'PRESS INCLINADO': U(2) };
    const { body, warnings } = routineToApi({ ...front, rest: { W: 60, R: 90, F: 120 } }, (s) => ids[s.name], { version: 3 });
    expect(warnings).toEqual([]);
    expect(body.version).toBe(3);
    expect(body.rest).toEqual({ W: 60, R: 90, F: 120 });
    expect(body.slots[0]).toMatchObject({ id: U(11), options: [U(1), U(2)] });
    expect(body.slots[0].sets[1]).toMatchObject({ id: U(15), set_kind: 'dropset', target_rpe: 10 });
    expect(body.slots[0].sets[1].drops).toHaveLength(2);
  });
  it('conserva los valores tal como se escribieron y los objetivos de cada descenso', () => {
    const { body, warnings } = routineToApi({
      name: 'R',
      rest: { R: 90, W: 5 },
      exercises: [{
        name: 'A',
        alternatives: ['B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L'].map((name) => ({ name })),
        sets: [
          { setType: 'R', reps: '8-10', weight: '60', rpe: '', targetRpe: '8' },
          { setType: 'F', setKind: 'dropset', weight: 50, reps: 8, drops: [{ weight: '40', reps: 'fallo' }, { weight: 30 }] },
        ],
      }],
    }, (s) => U(s.name.charCodeAt(0)));
    expect(warnings).toEqual([]);
    expect(body.rest).toEqual({ R: 90 });
    expect(body.slots[0].options).toHaveLength(11);
    expect(body.slots[0].sets[0]).toMatchObject({ target_reps: 8, entry: { weight: '60', reps: '8-10', rpe: null, target_rpe: '8' }, drops: [] });
    expect(body.slots[0].sets[1].drops).toEqual([
      { weight: '40', reps: 'fallo', rpe: null, target_rpe: null },
      { weight: '30', reps: null, rpe: null, target_rpe: null },
    ]);
    const back = routineFromApi({
      id: U(20), name: 'R', version: 1, rest: { R: 90 },
      slots: [{ id: U(21), position: 0, options: [{ position: 0, exercise: { id: U(1), name: 'A', muscle_code: 'chest', equipment_code: 'barbell' } }],
        sets: [{ id: U(22), position: 0, set_type: 'F', set_kind: 'dropset', planned_drops: 1, target_reps: 8, entry: { weight: '50', reps: '8-10', rpe: null, target_rpe: null }, drops: [{ weight: '40', reps: 'fallo', rpe: null, target_rpe: null }] }] }],
    });
    expect(back.rest).toEqual({ R: 90 });
    expect(back.exercises[0].sets[0]).toMatchObject({ weight: '50', reps: '8-10', rpe: '', targetRpe: '' });
    expect(back.exercises[0].sets[0].drops).toEqual([{ id: `${U(22)}-d0`, weight: '40', reps: 'fallo', rpe: '', targetRpe: '' }]);
  });
  it('lee repeticiones objetivo', () => {
    expect(targetRepsToApi('12')).toBe(12);
    expect(targetRepsToApi('')).toBeNull();
    expect(targetRepsToApi(6)).toBe(6);
    expect(targetRepsToApi('0')).toBeNull();
  });
});

describe('plan semanal', () => {
  it('ida y vuelta de semanas', () => {
    const front = planFromApi({ weeks_count: 2, start_date: '2026-10-12', manual_active_week: null, weeks: [{ 0: null, 1: { id: U(10), name: 'Torso' }, 2: null, 3: null, 4: null, 5: null, 6: null }, { 0: null, 1: null, 2: null, 3: null, 4: null, 5: null, 6: null }] });
    expect(front.weeks[0][1]).toBe(U(10));
    expect(front.weeksCount).toBe(2);
    const body = planToApi({ ...front, manualActiveWeek: 1 });
    expect(body.weeks[0]['1']).toBe(U(10));
    expect(body.weeks).toHaveLength(2);
    expect(body.manual_active_week).toBe(1);
  });
  it('descarta ids que no son UUID (rutinas de Firestore)', () => {
    expect(planToApi({ weeksCount: 1, weeks: { 0: { 1: 'abcFirestoreId' } } }).weeks[0]['1']).toBeNull();
  });
});

describe('entrenamientos', () => {
  const detail = {
    id: U(20), session_type: 'strength', name: 'Torso', local_date: '2026-10-14', status: 'completed', version: 2,
    started_at: at(2026, 10, 14, 18, 0), completed_at: at(2026, 10, 14, 19, 5), total_volume_kg: 1000, routine_id: U(10),
    exercises: [{
      id: U(21), position: 0, exercise_id: U(1), name: 'PRESS DE BANCA', muscle_code: 'chest', equipment_code: 'barbell',
      sets: [
        { id: U(22), position: 0, weight_kg: 80, reps: 8, rpe: 8, target_rpe: 8, set_type: 'R', set_kind: 'normal', completed_at: at(2026, 10, 14, 18, 15), drops: [] },
        { id: U(23), position: 1, weight_kg: 70, reps: 10, rpe: 10, target_rpe: null, set_type: 'F', set_kind: 'dropset', completed_at: at(2026, 10, 14, 18, 25), drops: [{ id: U(24), position: 0, weight_kg: 50, reps: 6, rpe: 10 }] },
      ],
    }],
  };

  it('documento de la API → forma de Firestore', () => {
    const w = workoutFromApi(detail);
    expect(w).toMatchObject({ id: U(20), title: 'Torso', startTime: '18:00', endTime: '19:05', totalVolume: 1000, routineId: U(10), sessionType: 'strength' });
    expect(w.date.toISOString()).toBe(at(2026, 10, 14, 18, 0));
    expect(w.exercises[0]).toMatchObject({ muscle: 'PECHO', type: 'BARRA' });
    expect(w.exercises[0].sets[0]).toMatchObject({ weight: 80, reps: 8, timestamp: '18:15:00' });
    expect(w.exercises[0].sets[1].drops[0]).toMatchObject({ weight: 50, reps: 6 });
  });

  it('forma de Firestore → cuerpo de /workouts/log', () => {
    const w = workoutFromApi(detail);
    const body = strengthWorkoutToApi({ ...w, exercises: w.exercises.map((ex) => ({ ...ex, exerciseId: 'bench-press' })) }, () => U(1));
    expect(body).toMatchObject({ name: 'Torso', started_at: at(2026, 10, 14, 18, 0), completed_at: at(2026, 10, 14, 19, 5), routine_id: U(10) });
    expect(body.version).toBeUndefined();
    expect(body.exercises[0].exercise_id).toBe(U(1));
    expect(body.exercises[0].sets[0]).toMatchObject({ set_type: 'R', weight_kg: 80, reps: 8, completed_at: at(2026, 10, 14, 18, 15) });
    expect(body.exercises[0].sets[0].id).toBeUndefined();
    expect(body.exercises[0].sets[1].drops).toEqual([{ weight_kg: 50, reps: 6, rpe: 10 }]);
  });

  it('completedAt en milisegundos viaja como ISO', () => {
    const body = strengthWorkoutToApi({ date: new Date('2026-10-14T16:00:00Z'), exercises: [{ exerciseId: 'squat', sets: [{ setType: 'R', weight: 100, reps: 5, completedAt: Date.parse('2026-10-14T16:20:00Z') }] }] }, () => U(5));
    expect(body.exercises[0].sets[0].completed_at).toBe('2026-10-14T16:20:00.000Z');
  });

  it('conserva RIR 0 y 0,5 en series, objetivos y drops al guardar y editar', () => {
    const workout = {
      effortScale: 'RIR',
      date: new Date('2026-10-14T16:00:00Z'),
      exercises: [{ sets: [{
        reps: 8, rpe: 0, targetRpe: '0,5', setKind: 'dropset',
        drops: [{ reps: 6, rpe: '0,5', targetRpe: 0 }, { rpe: null }],
      }] }],
    };
    const body = strengthWorkoutToApi(workout, () => U(1));
    const [set] = body.exercises[0].sets;
    expect(body.effort_scale).toBe('rir');
    expect(set).toMatchObject({ rpe: 0, target_rpe: 0.5, drops: [
      { rpe: 0.5, target_rpe: 0 }, { rpe: null },
    ] });
    const read = workoutFromApi(body);
    expect(read).toMatchObject({ effortScale: 'RIR', exercises: [{ sets: [{
      effortScale: 'RIR', rpe: 0, targetRpe: 0.5, drops: [{ rpe: 0.5, targetRpe: 0 }, { rpe: null }],
    }] }] });
    const converted = strengthWorkoutToApi(read, () => U(1), { version: 2, storedEffortScale: 'rpe' });
    expect(converted).toMatchObject({ version: 2, effort_scale: 'rpe', exercises: [{ sets: [{
      rpe: 10, target_rpe: 9.5, drops: [{ rpe: 9.5, target_rpe: 10 }, { rpe: null }],
    }] }] });
    const restored = strengthWorkoutToApi(workoutFromApi(converted), () => U(1), { storedEffortScale: 'rir' });
    expect(restored.exercises[0].sets[0]).toMatchObject({
      rpe: 0, target_rpe: 0.5, drops: [{ rpe: 0.5, target_rpe: 0 }, { rpe: null }],
    });
  });

  it('una serie vacía no lleva completed_at y un calentamiento no puede ser descendente', () => {
    const body = strengthWorkoutToApi({
      date: new Date(2026, 9, 14, 18, 0), startTime: '18:00', endTime: '19:00',
      exercises: [{ exerciseId: 'squat', sets: [{ setType: 'W', setKind: 'dropset', weight: '', reps: 0, timestamp: '18:10:00', drops: [{}] }] }],
    }, () => U(5));
    expect(body.exercises[0].sets[0]).toEqual({ set_type: 'W', set_kind: 'normal', weight_kg: null, reps: null, rpe: null, target_rpe: null });
  });

  it('cardio ida y vuelta', () => {
    const body = cardioWorkoutToApi({ date: new Date(2026, 9, 14, 7, 0), startTime: '08:00', notes: null, cardioStats: { type: 'Bici Estática', duration: 35, distance: 6.2, calories: 380, heartRate: 152, steps: null } });
    expect(body).toEqual({ activity_type: 'stationary_bike', started_at: at(2026, 10, 14, 8, 0), duration_seconds: 2100, distance_meters: 6200, calories: 380, average_heart_rate: 152, steps: null, notes: null });
    const w = workoutFromApi({ id: U(30), session_type: 'cardio', name: 'Cardio: Bici', started_at: '2026-10-14T06:00:00Z', completed_at: '2026-10-14T06:35:00Z', duration_seconds: 2100, cardio: { activity_type: 'stationary_bike', distance_meters: 6200, calories: 380, average_heart_rate: 152, steps: null } });
    expect(w.cardioStats).toEqual({ type: 'Bici Estática', duration: 35, distance: 6.2, calories: 380, heartRate: 152, steps: 0 });
  });
});
