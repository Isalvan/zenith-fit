/**
 * Traducción entre las formas de Firestore que usa la interfaz y los recursos de
 * aether-backend (/api/v1/zenith). La interfaz sigue trabajando con la forma de
 * Firestore; solo la capa de datos conoce la de la API.
 *
 * Reglas: pesos siempre en kg; fechas locales YYYY-MM-DD; instantes ISO UTC.
 */
import { toMadridDateId } from '../../utils/dateUtils';

/* ─── Catálogo: músculos y equipamiento ─────────────────────────────── */

export const MUSCLE_TO_CODE = {
  PECHO: 'chest', ESPALDA: 'back', PIERNAS: 'legs', HOMBROS: 'shoulders', BRAZOS: 'arms', CORE: 'core',
};
export const CODE_TO_MUSCLE = {
  chest: 'PECHO', back: 'ESPALDA', legs: 'PIERNAS', shoulders: 'HOMBROS', arms: 'BRAZOS', core: 'CORE', other: 'OTROS',
};
export const EQUIPMENT_TO_CODE = {
  BARRA: 'barbell', MANCUERNA: 'dumbbell', CABLE: 'cable', 'MÁQUINA': 'machine', MAQUINA: 'machine',
  'PESO CORPORAL': 'bodyweight',
};
export const CODE_TO_EQUIPMENT = {
  barbell: 'BARRA', dumbbell: 'MANCUERNA', cable: 'CABLE', machine: 'MÁQUINA', bodyweight: 'PESO CORPORAL', other: 'OTRO',
};

const upper = (value) => String(value || '').trim().toUpperCase();
export const muscleToCode = (muscle) => MUSCLE_TO_CODE[upper(muscle)] || 'other';
export const equipmentToCode = (type) => EQUIPMENT_TO_CODE[upper(type)] || 'other';
export const codeToMuscle = (code) => CODE_TO_MUSCLE[code] || 'OTROS';
export const codeToEquipment = (code) => CODE_TO_EQUIPMENT[code] || 'OTRO';

/** Id que usa la interfaz: la clave estable del sistema ('bench-press') o el UUID del propio. */
export const frontExerciseId = (exercise) => exercise?.system_key || exercise?.id || null;

export function exerciseFromApi(exercise) {
  if (!exercise) return null;
  const id = frontExerciseId(exercise);
  return {
    id,
    exerciseId: id,
    docId: exercise.id,
    backendId: exercise.id,
    name: exercise.name,
    muscle: codeToMuscle(exercise.muscle_code),
    type: codeToEquipment(exercise.equipment_code),
    isSystem: !!exercise.is_system,
    isActive: exercise.is_active !== false,
    ...(restFromApi(exercise.rest) ? { rest: restFromApi(exercise.rest) } : {}),
  };
}

export const exerciseToApi = (data) => ({
  name: String(data.name || '').trim().slice(0, 100),
  muscle_code: muscleToCode(data.muscle),
  equipment_code: equipmentToCode(data.type),
  ...('rest' in data ? { rest: restToApi(data.rest) } : {}),
});

/* ─── Números ──────────────────────────────────────────────────────── */

const toNumberOrNull = (value) => {
  if (value === '' || value === null || value === undefined) return null;
  const n = typeof value === 'number' ? value : Number(String(value).replace(',', '.'));
  return Number.isFinite(n) ? n : null;
};
const round2 = (n) => (n === null ? null : Math.round(n * 100) / 100);
export const kgOrNull = (value) => {
  const n = toNumberOrNull(value);
  return n === null || n <= 0 ? null : round2(Math.min(n, 1000));
};
export const intOrNull = (value) => {
  const n = toNumberOrNull(value);
  return n === null ? null : Math.max(0, Math.round(n));
};
/** Repeticiones objetivo de una rutina: admite rangos de texto ('8-10'); la API solo un entero. */
export const targetRepsToApi = (value) => {
  const match = typeof value === 'number' ? [value] : String(value ?? '').match(/\d+/);
  const n = match ? intOrNull(match[0]) : null;
  return n !== null && n >= 1 ? Math.min(n, 32767) : null;
};
export const rpeOrNull = (value) => {
  const n = toNumberOrNull(value);
  if (n === null || n <= 0) return null;
  return Math.min(10, Math.max(1, Math.round(n * 2) / 2));
};

/* ─── Horas ────────────────────────────────────────────────────────── */
// Las horas HH:mm de la interfaz (inicio, fin, sello de serie, hora del pesaje) son
// del reloj del dispositivo, como hace hoy la app con Firestore.

const pad = (n) => String(n).padStart(2, '0');

/** HH:mm de un instante en la hora del dispositivo. */
export function hhmm(iso) {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** HH:mm:ss de un instante (formato del sello de las series). */
export function hhmmss(iso) {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

/** Fecha YYYY-MM-DD del dispositivo para un instante. */
export function localDateId(date) {
  const d = date instanceof Date ? date : new Date(date);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Instante ISO de una fecha (YYYY-MM-DD) y una hora (HH:mm[:ss]) del dispositivo. */
export function localIso(dateId, time) {
  const match = String(time || '').match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
  if (!dateId || !match) return null;
  const [y, m, d] = dateId.split('-').map(Number);
  return new Date(y, m - 1, d, Number(match[1]), Number(match[2]), Number(match[3] || 0)).toISOString();
}

/* ─── Ajustes ──────────────────────────────────────────────────────── */

export function settingsFromApi(s = {}) {
  return {
    unit: s.weight_unit || 'kg',
    distanceUnit: s.distance_unit || 'km',
    weeklyTarget: s.weekly_workout_goal ?? null,
    availableDays: Array.isArray(s.available_days) ? s.available_days : [],
    height: s.height_cm ?? '',
    birthDate: s.birth_date || '',
    targetWeight: s.target_weight_kg ?? null,
    goal: s.goal || '',
    injuries: s.injuries || '',
    description: s.description || '',
    effortScale: (s.effort_scale || 'rpe').toUpperCase(),
    notificationEnabled: !!s.internal_reminders_enabled,
    notificationTime: s.reminder_time || '',
    notificationDays: Array.isArray(s.reminder_days) ? s.reminder_days : [],
    restPushEnabled: !!s.rest_push_enabled,
    theme: s.theme || null,
    title: s.title || null,
  };
}

const nullIfBlank = (value) => (value === '' || value === undefined ? null : value);
const days = (value) => (Array.isArray(value)
  ? [...new Set(value.map(Number).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))]
  : null);

/** Solo los campos de /zenith/settings; la zona horaria va a las preferencias de la cuenta. */
export function settingsToApi(partial = {}) {
  const out = {};
  if ('unit' in partial) out.weight_unit = partial.unit === 'lb' ? 'lb' : 'kg';
  if ('weeklyTarget' in partial && partial.weeklyTarget) out.weekly_workout_goal = Math.min(7, Math.max(1, Number(partial.weeklyTarget)));
  if ('availableDays' in partial) out.available_days = days(partial.availableDays);
  if ('height' in partial) {
    const h = toNumberOrNull(partial.height);
    out.height_cm = h === null || h <= 0 ? null : Math.round(Math.min(h, 300) * 10) / 10;
  }
  if ('birthDate' in partial) out.birth_date = nullIfBlank(partial.birthDate);
  if ('targetWeight' in partial) out.target_weight_kg = kgOrNull(partial.targetWeight);
  if ('goal' in partial) out.goal = nullIfBlank(partial.goal ? String(partial.goal).slice(0, 200) : partial.goal);
  if ('injuries' in partial) out.injuries = nullIfBlank(partial.injuries);
  if ('description' in partial) out.description = nullIfBlank(partial.description);
  if ('effortScale' in partial && partial.effortScale) out.effort_scale = String(partial.effortScale).toLowerCase() === 'rir' ? 'rir' : 'rpe';
  if ('notificationEnabled' in partial) out.internal_reminders_enabled = !!partial.notificationEnabled;
  if ('notificationTime' in partial) out.reminder_time = nullIfBlank(partial.notificationTime);
  if ('notificationDays' in partial) out.reminder_days = days(partial.notificationDays);
  if ('restPushEnabled' in partial) out.rest_push_enabled = !!partial.restPushEnabled;
  if ('theme' in partial) out.theme = nullIfBlank(partial.theme ? String(partial.theme).slice(0, 50) : partial.theme);
  if ('title' in partial) out.title = nullIfBlank(partial.title ? String(partial.title).slice(0, 60) : partial.title);
  return out;
}

/* ─── Peso corporal ────────────────────────────────────────────────── */

export function bodyWeightFromApi(entry) {
  return {
    id: entry.log_date,
    backendId: entry.id,
    date: entry.log_date,
    weight: Number(entry.weight_kg),
    note: entry.note || '',
    time: entry.measured_at ? hhmm(entry.measured_at) : '',
    createdAt: entry.created_at ? new Date(entry.created_at) : null,
    updatedAt: entry.updated_at ? new Date(entry.updated_at) : null,
  };
}

export function bodyWeightToApi({ date, weight, note = '', time = '' }) {
  return {
    weight_kg: kgOrNull(weight),
    note: note?.trim() ? note.trim().slice(0, 1000) : null,
    measured_at: time?.trim() ? localIso(date, time.trim()) : null,
  };
}

/* ─── Justificantes de racha ───────────────────────────────────────── */

export const API_PROTECTION_REASONS = ['sick', 'injury', 'vacation', 'personal', 'other'];

/** Igual que en Firestore, una nota o zona ausente se borra (la API conserva lo omitido, así que se envía null). */
export function protectionToApi({ reason, notes = '', zone = '' }) {
  const trimmedNotes = typeof notes === 'string' ? notes.trim().slice(0, 500) : '';
  const safeReason = API_PROTECTION_REASONS.includes(reason) ? reason : 'other';
  const trimmedZone = safeReason === 'injury' && typeof zone === 'string' ? zone.trim().slice(0, 100) : '';
  return { reason: safeReason, notes: trimmedNotes || null, zone: trimmedZone || null };
}

export function protectionFromApi(p) {
  return {
    id: p.date,
    backendId: p.id,
    date: p.date,
    reason: p.reason,
    ...(p.notes ? { notes: p.notes } : {}),
    ...(p.zone ? { zone: p.zone } : {}),
    createdAt: p.created_at ? new Date(p.created_at) : null,
    updatedAt: p.updated_at ? new Date(p.updated_at) : null,
  };
}

/* ─── Rutinas ──────────────────────────────────────────────────────── */

const REST_TYPES = ['W', 'R', 'F'];
const ENTRY_FIELDS = [['weight', 'weight'], ['reps', 'reps'], ['rpe', 'rpe'], ['targetRpe', 'target_rpe']];

/** Valor de la interfaz tal como se escribió → texto de `entry` (null si está vacío). */
function entryText(value) {
  if (value === null || value === undefined) return null;
  const text = String(value).trim().slice(0, 20);
  return text === '' ? null : text;
}

/** Serie o descenso de la interfaz → objeto `entry` de la API. */
function entryToApi(src = {}) {
  const out = {};
  ENTRY_FIELDS.forEach(([front, api]) => { out[api] = entryText(src[front]); });
  return out;
}

/** `entry` de la API → campos de la interfaz ('' si no hay valor). */
function entryFromApi(entry, fallback = {}) {
  const out = {};
  ENTRY_FIELDS.forEach(([front, api]) => {
    const value = entry ? entry[api] : fallback[api];
    out[front] = value ?? '';
  });
  return out;
}

const restOrNull = (value) => {
  const n = Number(value);
  return Number.isFinite(n) && n >= 15 && n <= 600 ? Math.round(n) : null;
};

/** Descanso por tipo de serie de la interfaz → `rest` de la API (null si no hay ninguno). */
export function restToApi(rest) {
  if (!rest || typeof rest !== 'object') return null;
  const out = {};
  REST_TYPES.forEach((t) => { const v = restOrNull(rest[t]); if (v !== null) out[t] = v; });
  return Object.keys(out).length ? out : null;
}

export function restFromApi(rest) {
  const out = restToApi(rest);
  return out || undefined;
}

/**
 * La rutina de la interfaz guarda, por ejercicio, el principal (main*), el elegido
 * y las alternativas; en la API es un hueco con opciones (0 = principal).
 */
export function routineFromApi(routine) {
  const derivedRest = {};
  const exercises = (routine.slots || []).map((slot) => {
    const options = [...(slot.options || [])].sort((a, b) => a.position - b.position).map((o) => exerciseFromApi(o.exercise));
    const main = options[0] || { name: 'EJERCICIO', muscle: 'OTROS', type: 'OTRO' };
    const sets = [...(slot.sets || [])].sort((a, b) => a.position - b.position).map((s) => {
      if (s.rest_seconds && derivedRest[s.set_type] === undefined) derivedRest[s.set_type] = s.rest_seconds;
      const values = entryFromApi(s.entry, { weight: s.target_weight_kg, reps: s.target_reps, target_rpe: s.target_rpe });
      const drops = Array.isArray(s.drops)
        ? s.drops.map((d, i) => ({ id: `${s.id}-d${i}`, ...entryFromApi(d) }))
        : Array.from({ length: s.planned_drops || 0 }, (_, i) => ({ id: `${s.id}-d${i}`, weight: '', reps: '', rpe: '', targetRpe: '' }));
      return {
        id: s.id,
        setKind: s.set_kind || 'normal',
        setType: s.set_type || 'R',
        ...values,
        drops,
      };
    });
    return {
      slotId: slot.id,
      exerciseId: main.exerciseId,
      name: main.name,
      muscle: main.muscle,
      type: main.type,
      mainExerciseId: main.exerciseId,
      mainName: main.name,
      mainMuscle: main.muscle,
      mainType: main.type,
      alternatives: options.slice(1).map((o) => ({ exerciseId: o.exerciseId, name: o.name, muscle: o.muscle, type: o.type })),
      ...(slot.notes ? { notes: slot.notes } : {}),
      sets,
    };
  });
  // Rutinas antiguas sin `rest`: se reconstruye del descanso de sus series.
  const rest = restFromApi(routine.rest) || restFromApi(derivedRest);
  return {
    id: routine.id,
    name: routine.name,
    notes: routine.notes || '',
    version: routine.version,
    isActive: routine.is_active !== false,
    exercises,
    ...(rest ? { rest } : {}),
    slotsCount: routine.slots_count,
    setsCount: routine.sets_count,
    createdAt: routine.created_at ? new Date(routine.created_at) : null,
    updatedAt: routine.updated_at ? new Date(routine.updated_at) : null,
  };
}

/**
 * Cuerpo de POST/PUT de rutina. `resolveId(snapshot)` devuelve el UUID del
 * ejercicio en el backend (la capa de datos lo resuelve antes, creando los propios).
 * `entry` y `drops` guardan los valores tal como se escribieron; los campos numéricos son su lectura.
 */
export function routineToApi(routine, resolveId, { version, keepIds = true } = {}) {
  const warnings = [];
  const slots = (routine.exercises || []).slice(0, 50).map((ex) => {
    const mainSnapshot = ex.mainExerciseId || ex.mainName
      ? { exerciseId: ex.mainExerciseId, name: ex.mainName || ex.name, muscle: ex.mainMuscle || ex.muscle, type: ex.mainType || ex.type }
      : ex;
    const optionIds = [resolveId(mainSnapshot), ...(ex.alternatives || []).map(resolveId)].filter(Boolean);
    const unique = [...new Set(optionIds)];
    const sets = (ex.sets || []).slice(0, 30).map((s) => {
      const setType = REST_TYPES.includes(s.setType) ? s.setType : 'R';
      const setKind = s.setKind === 'dropset' && setType !== 'W' ? 'dropset' : 'normal';
      const drops = setKind === 'dropset' ? (s.drops || []).slice(0, 14).map((d) => entryToApi(d)) : [];
      return {
        ...(keepIds && isUuid(s.id) ? { id: s.id } : {}),
        set_type: setType,
        set_kind: setKind,
        target_weight_kg: kgOrNull(s.weight),
        target_reps: targetRepsToApi(s.reps),
        target_rpe: rpeOrNull(s.targetRpe),
        entry: entryToApi(s),
        drops,
      };
    });
    return {
      ...(keepIds && isUuid(ex.slotId) ? { id: ex.slotId } : {}),
      notes: ex.notes || null,
      options: unique.slice(0, 11),
      sets,
    };
  }).filter((slot) => slot.options.length > 0);
  const body = {
    name: String(routine.name || 'Rutina').trim().slice(0, 160),
    notes: routine.notes || null,
    rest: restToApi(routine.rest),
    slots,
  };
  if (version !== undefined) body.version = version;
  return { body, warnings };
}

export const isUuid = (value) => typeof value === 'string'
  && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);

/* ─── Plan semanal ─────────────────────────────────────────────────── */

const emptyWeek = () => ({ 0: null, 1: null, 2: null, 3: null, 4: null, 5: null, 6: null });

const dayRoutineId = (value) => (typeof value === 'string' ? value : value?.id ?? null);

/** Semanas de la API (lista; día → rutina) + semanas de descarga → mapa de semanas de Firestore. */
function weeksFromApi(apiWeeks, deloadWeeks) {
  const deload = new Set(Array.isArray(deloadWeeks) ? deloadWeeks : []);
  const weeks = {};
  (apiWeeks || []).forEach((week, i) => {
    const w = emptyWeek();
    for (let d = 0; d <= 6; d++) w[d] = dayRoutineId(week?.[String(d)]);
    if (deload.has(i)) w.deload = true;
    weeks[i] = w;
  });
  if (!Object.keys(weeks).length) weeks[0] = emptyWeek();
  return weeks;
}

function planFieldsFromApi(plan) {
  const weeks = weeksFromApi(plan.weeks, plan.deload_weeks);
  return {
    weeksCount: plan.weeks_count || Object.keys(weeks).length,
    startDate: plan.start_date || toMadridDateId(new Date()),
    manualActiveWeek: typeof plan.manual_active_week === 'number' ? plan.manual_active_week : null,
    weeks,
  };
}

/** Plan vigente; un cambio que espera a un lunes futuro va en `pendingPlan`, como en Firestore. */
export function planFromApi(plan) {
  return {
    ...planFieldsFromApi(plan),
    ...(plan.pending?.effective_from ? { pendingPlan: { plan: planFieldsFromApi(plan.pending), effectiveFrom: plan.pending.effective_from } } : {}),
    updatedAt: plan.updated_at ? new Date(plan.updated_at) : null,
  };
}

/** Versión del historial → documento de versions/{effectiveFrom} de Firestore. */
export function planVersionFromApi(version) {
  return {
    id: version.effective_from,
    ...planFieldsFromApi(version),
    createdAt: version.created_at ? new Date(version.created_at) : null,
  };
}

export function planToApi(plan, { effectiveFrom } = {}) {
  const weeksCount = Math.min(12, Math.max(1, Number(plan.weeksCount) || 1));
  const weeks = [];
  const deloadWeeks = [];
  for (let i = 0; i < weeksCount; i++) {
    const src = plan.weeks?.[i] || {};
    const out = {};
    for (let d = 0; d <= 6; d++) out[String(d)] = isUuid(src[d]) ? src[d] : null;
    weeks.push(out);
    if (src.deload === true) deloadWeeks.push(i);
  }
  const body = { weeks_count: weeksCount, weeks, deload_weeks: deloadWeeks };
  if (plan.startDate) body.start_date = plan.startDate;
  body.manual_active_week = typeof plan.manualActiveWeek === 'number' && plan.manualActiveWeek < weeksCount ? plan.manualActiveWeek : null;
  if (effectiveFrom) body.effective_from = effectiveFrom;
  return body;
}

export function templateFromApi(template) {
  const plan = planFieldsFromApi(template);
  return { id: template.id, name: template.name, weeksCount: plan.weeksCount, weeks: plan.weeks, createdAt: template.created_at ? new Date(template.created_at) : null };
}

/* ─── Entrenamientos ───────────────────────────────────────────────── */

export const CARDIO_TO_API = {
  Cinta: 'treadmill', Correr: 'running', Ciclismo: 'cycling', 'Bici Estática': 'stationary_bike',
  Remo: 'rowing', 'Elíptica': 'elliptical', Caminar: 'walking', Otro: 'other',
};
export const CARDIO_FROM_API = Object.fromEntries(Object.entries(CARDIO_TO_API).map(([k, v]) => [v, k]));

function setFromApi(s, effortScale) {
  return {
    id: s.id,
    setKind: s.set_kind || 'normal',
    setType: s.set_type || 'R',
    weight: s.weight_kg ?? 0,
    reps: s.reps ?? 0,
    rpe: s.rpe ?? null,
    targetRpe: s.target_rpe ?? null,
    ...(effortScale ? { effortScale } : {}),
    timestamp: s.completed_at ? hhmmss(s.completed_at) : null,
    completedAt: s.completed_at || null,
    drops: [...(s.drops || [])].sort((a, b) => a.position - b.position).map((d) => ({
      id: d.id, weight: d.weight_kg ?? 0, reps: d.reps ?? 0, rpe: d.rpe ?? null, targetRpe: d.target_rpe ?? null,
    })),
  };
}

/** Resumen o documento completo de la API → entreno con la forma de Firestore. */
export function workoutFromApi(w) {
  const started = w.started_at ? new Date(w.started_at) : null;
  const completed = w.completed_at ? new Date(w.completed_at) : null;
  const date = started || completed || new Date();
  const base = {
    id: w.id,
    version: w.version,
    status: w.status || 'completed',
    sessionType: w.session_type || 'strength',
    name: w.name,
    title: w.name,
    date,
    createdAt: date,
    updatedAt: w.updated_at ? new Date(w.updated_at) : null,
    localDate: w.local_date,
    startTime: hhmm(w.started_at),
    endTime: hhmm(w.completed_at),
    notes: w.notes || null,
    effortScale: w.effort_scale ? w.effort_scale.toUpperCase() : undefined,
    totalVolume: w.total_volume_kg ?? 0,
    ...(w.routine_id ? { routineId: w.routine_id } : {}),
    ...(w.routine_name ? { routineName: w.routine_name } : {}),
    ...(w.client_id ? { clientId: w.client_id } : {}),
  };
  if (base.sessionType === 'cardio' && w.cardio) {
    base.cardioStats = {
      type: CARDIO_FROM_API[w.cardio.activity_type] || 'Otro',
      duration: w.duration_seconds ? Math.round(w.duration_seconds / 60) : 0,
      distance: w.cardio.distance_meters != null ? Math.round(w.cardio.distance_meters / 10) / 100 : 0,
      calories: w.cardio.calories ?? 0,
      heartRate: w.cardio.average_heart_rate ?? 0,
      steps: w.cardio.steps ?? 0,
    };
  }
  if (Array.isArray(w.exercises)) {
    base.exercises = [...w.exercises].sort((a, b) => a.position - b.position).map((ex) => ({
      rowId: ex.id,
      exerciseId: ex.exercise_id,
      backendExerciseId: ex.exercise_id,
      name: ex.name,
      muscle: codeToMuscle(ex.muscle_code),
      type: codeToEquipment(ex.equipment_code),
      ...(ex.notes ? { notes: ex.notes } : {}),
      sets: [...(ex.sets || [])].sort((a, b) => a.position - b.position).map((s) => setFromApi(s, base.effortScale)),
    }));
  } else {
    base.exercisesCount = w.exercises_count ?? 0;
    base.completedSetsCount = w.completed_sets_count ?? 0;
  }
  return base;
}

/**
 * Instantes de inicio y fin de una sesión a partir de la fecha y de las horas HH:mm
 * de la interfaz. Si la hora de fin es anterior a la de inicio, cruza la medianoche.
 */
export function sessionInstants({ date, startTime, endTime }) {
  const d = date instanceof Date ? date : new Date(date || Date.now());
  const dateId = localDateId(d);
  let startedAt = startTime ? localIso(dateId, startTime) : d.toISOString();
  let completedAt = endTime ? localIso(dateId, endTime) : null;
  if (!startedAt) startedAt = d.toISOString();
  if (completedAt && completedAt < startedAt) {
    completedAt = new Date(new Date(completedAt).getTime() + 24 * 3600 * 1000).toISOString();
  }
  if (!completedAt || completedAt === startedAt) {
    completedAt = new Date(new Date(startedAt).getTime() + 60 * 1000).toISOString();
  }
  // La API limita una sesión a 12 horas.
  const max = new Date(startedAt).getTime() + 12 * 3600 * 1000;
  if (new Date(completedAt).getTime() > max) completedAt = new Date(max).toISOString();
  return { startedAt, completedAt };
}

/** Instante en ISO: admite milisegundos, Date, Timestamp de Firestore o texto ISO. */
export function toIsoOrNull(value) {
  if (value === null || value === undefined || value === '') return null;
  const date = typeof value?.toDate === 'function' ? value.toDate()
    : value instanceof Date ? value
      : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

// El documento de fuerza guarda el esfuerzo en la escala de la sesión, con un decimal.
function workoutEffortScale(value) {
  const scale = upper(value);
  if (scale === 'RPE' || scale === 'RIR') return scale.toLowerCase();
  return undefined;
}

function workoutEffortToApi(value, convertScale) {
  const effort = toNumberOrNull(value);
  if (effort === null) return null;
  const tenths = Math.round(Math.min(10, Math.max(0, effort)) * 10);
  return (convertScale ? 100 - tenths : tenths) / 10;
}

function setToApi(s, { dateId, keepIds, inputScale, outputScale }) {
  const scale = workoutEffortScale(s.effortScale) || inputScale;
  const convertScale = !!scale && !!outputScale && scale !== outputScale;
  const setType = ['W', 'R', 'F'].includes(s.setType) ? s.setType : 'R';
  const setKind = s.setKind === 'dropset' && setType !== 'W' ? 'dropset' : 'normal';
  const reps = intOrNull(s.reps);
  let completedAt = toIsoOrNull(s.completedAt);
  if (!completedAt && s.timestamp && dateId) completedAt = localIso(dateId, s.timestamp);
  return {
    ...(keepIds && isUuid(s.id) ? { id: s.id } : {}),
    set_type: setType,
    set_kind: setKind,
    weight_kg: kgOrNull(s.weight),
    reps: reps && reps > 0 ? reps : null,
    rpe: workoutEffortToApi(s.rpe, convertScale),
    target_rpe: workoutEffortToApi(s.targetRpe, convertScale),
    ...(completedAt && reps > 0 ? { completed_at: completedAt } : {}),
    ...(setKind === 'dropset' ? {
      drops: (s.drops || []).slice(0, 14).map((d) => ({
        ...(keepIds && isUuid(d.id) ? { id: d.id } : {}),
        weight_kg: kgOrNull(d.weight),
        reps: intOrNull(d.reps) || null,
        rpe: workoutEffortToApi(d.rpe, convertScale),
        ...(d.targetRpe == null ? {} : { target_rpe: workoutEffortToApi(d.targetRpe, convertScale) }),
      })),
    } : {}),
  };
}

/**
 * Entreno de fuerza (forma de Firestore) → cuerpo de /workouts/log (sin version)
 * o de PUT /workouts/{id} (con version y conservando ids).
 */
export function strengthWorkoutToApi(workout, resolveId, { version, keepIds = false, storedEffortScale } = {}) {
  const date = workout.date instanceof Date ? workout.date : new Date(workout.date || Date.now());
  const { startedAt, completedAt } = sessionInstants({ date, startTime: workout.startTime, endTime: workout.endTime });
  const dateId = localDateId(new Date(startedAt));
  const inputScale = workoutEffortScale(workout.effortScale);
  const outputScale = workoutEffortScale(storedEffortScale) || inputScale;
  const body = {
    name: String(workout.name || workout.title || 'Entrenamiento').trim().slice(0, 200),
    notes: workout.notes || null,
    started_at: startedAt,
    ...(outputScale ? { effort_scale: outputScale } : {}),
    exercises: (workout.exercises || []).slice(0, 50).map((ex) => ({
      ...(keepIds && isUuid(ex.rowId) ? { id: ex.rowId } : {}),
      exercise_id: ex.backendExerciseId && keepIds ? ex.backendExerciseId : resolveId(ex),
      notes: ex.notes || null,
      sets: (ex.sets || []).slice(0, 30).map((s) => setToApi(s, { dateId, keepIds, inputScale, outputScale })),
    })).filter((ex) => ex.exercise_id),
  };
  const routineName = typeof workout.routineName === 'string' ? workout.routineName.trim().slice(0, 200) : '';
  if (version !== undefined) {
    body.version = version;
    // Corregir la hora de fin solo se admite en sesiones terminadas; en curso la API la ignora.
    if (workout.endTime) body.completed_at = completedAt;
    if ('routineName' in workout) body.routine_name = routineName || null;
  } else {
    body.completed_at = completedAt;
    if (isUuid(workout.routineId)) body.routine_id = workout.routineId;
    if (routineName) body.routine_name = routineName;
    if (CLIENT_ID.test(workout.clientId || '')) body.client_id = workout.clientId;
  }
  return body;
}

const CLIENT_ID = /^[A-Za-z0-9_-]{1,128}$/;

export const API_CARDIO_MAX_DURATION_MINUTES = 720;

export function cardioWorkoutToApi(workout, { version } = {}) {
  const stats = workout.cardioStats || {};
  const date = workout.date instanceof Date ? workout.date : new Date(workout.date || Date.now());
  const { startedAt } = sessionInstants({ date, startTime: workout.startTime, endTime: null });
  const minutes = Number(stats.duration);
  const durationSeconds = Math.round(minutes * 60);
  if (!Number.isFinite(minutes) || durationSeconds < 1 || minutes > API_CARDIO_MAX_DURATION_MINUTES) {
    throw Object.assign(new RangeError('La duración del cardio está fuera del rango admitido.'), { code: 'invalid-argument' });
  }
  const body = {
    activity_type: CARDIO_TO_API[stats.type] || 'other',
    started_at: startedAt,
    duration_seconds: durationSeconds,
    distance_meters: stats.distance ? Math.round(Number(stats.distance) * 1000) : null,
    calories: intOrNull(stats.calories) || null,
    average_heart_rate: intOrNull(stats.heartRate) >= 20 ? Math.min(260, intOrNull(stats.heartRate)) : null,
    steps: intOrNull(stats.steps) || null,
    notes: workout.notes || null,
  };
  if (version !== undefined) body.version = version;
  else if (CLIENT_ID.test(workout.clientId || '')) body.client_id = workout.clientId;
  return body;
}
