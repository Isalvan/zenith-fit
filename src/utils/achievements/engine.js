// Motor de logros: función pura y determinista que recalcula todo desde el historial.
// No guarda contadores: con los mismos datos y el mismo `now` devuelve siempre lo mismo.
import { calculate1RM, getSetVolume } from '../setMetrics';
import { normalizeExerciseString } from '../exerciseResolution';
import { getAssignedRoutineIdForDate, getCurrentCycleWeek, normalizeWeeklyPlan } from '../routineUtils';
import { BASELINE_MONDAY } from '../weeklyPlanVersions';
import { ACHIEVEMENTS, ACHIEVEMENTS_BY_ID, LEVELS, TREE_NODES } from './catalog';

const TIME_ZONE = 'Europe/Madrid';
const DAY_MS = 86400000;

// --- Calendario (Europe/Madrid, semanas de lunes a domingo) ---
const madridFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit',
});

const toDate = (value) => {
  if (value == null) return null;
  const candidate = typeof value?.toDate === 'function' ? value.toDate() : value;
  if (!(candidate instanceof Date) && typeof candidate !== 'number' && typeof candidate !== 'string') return null;
  const date = candidate instanceof Date ? candidate : new Date(candidate);
  return Number.isNaN(date.getTime()) ? null : date;
};

export const toMadridDateId = (value) => {
  const date = toDate(value);
  if (!date) return null;
  const parts = madridFormatter.formatToParts(date);
  const part = (type) => parts.find((p) => p.type === type).value;
  return `${part('year')}-${part('month')}-${part('day')}`;
};

const idToUtc = (id) => Date.parse(`${id}T00:00:00Z`);
const shiftDayId = (id, days) => new Date(idToUtc(id) + days * DAY_MS).toISOString().slice(0, 10);
const weekdayOf = (id) => new Date(idToUtc(id)).getUTCDay();
export const mondayOf = (id) => shiftDayId(id, -((weekdayOf(id) + 6) % 7));
const isDayId = (value) => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(idToUtc(value));

const num = (value) => {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
};

// Hora «HH:mm» normalizada (admite «8:05»); null si no es válida
const toClock = (value) => {
  const match = typeof value === 'string' ? value.trim().match(/^(\d{1,2}):(\d{2})/) : null;
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours > 23 || minutes > 59) return null;
  return `${String(hours).padStart(2, '0')}:${match[2]}`;
};
const clockMinutes = (clock) => Number(clock.slice(0, 2)) * 60 + Number(clock.slice(3, 5));

// --- Entrenos ---
const workoutType = (raw) => raw.sessionType === 'cardio' ? 'cardio'
  : raw.sessionType == null || raw.sessionType === 'strength' ? 'strength' : 'other';
const workoutDate = (raw) => toDate(raw.date) || toDate(raw.createdAt);

// El plan cuenta la semana completa, incluso los días anteriores al primer entreno.
export function firstPlanWeek(workouts) {
  let first = null;
  for (const raw of workouts || []) {
    if (!raw || workoutType(raw) === 'other') continue;
    const date = workoutDate(raw);
    if (date && (!first || date < first)) first = date;
  }
  return first ? mondayOf(toMadridDateId(first)) : null;
}

// Fecha efectiva = date ?? createdAt, agrupada en el calendario de Madrid
const prepareWorkouts = (workouts) => (Array.isArray(workouts) ? workouts : [])
  .map((raw, index) => {
    if (!raw) return null;
    const at = workoutDate(raw);
    if (!at) return null;
    const dayId = toMadridDateId(at);
    return {
      raw, index, time: at.getTime(), dayId, weekId: mondayOf(dayId),
      type: workoutType(raw),
      exercises: Array.isArray(raw.exercises) ? raw.exercises.filter(Boolean) : [],
      cardio: raw.cardioStats || {},
    };
  })
  .filter(Boolean)
  .sort((a, b) => a.time - b.time || String(a.raw.id ?? '').localeCompare(String(b.raw.id ?? '')) || a.index - b.index);

// Tipo de serie: por defecto R; un dropset nunca es calentamiento
const setTypeOf = (set) => {
  const type = set?.setType || 'R';
  const isDropset = set?.setKind === 'dropset' || (Array.isArray(set?.drops) && set.drops.length > 0);
  return isDropset && type === 'W' ? 'R' : type;
};
const setsOf = (exercise) => (Array.isArray(exercise?.sets) ? exercise.sets.filter(Boolean) : []);
const isCompleted = (set) => num(set.reps) >= 1;
// Serie efectiva: normal o al fallo (sin calentamiento) y con al menos una repetición
const isEffective = (set) => setTypeOf(set) !== 'W' && isCompleted(set);
const effectiveSets = (exercise) => setsOf(exercise).filter(isEffective);
const validDropCount = (set) => (Array.isArray(set.drops) ? set.drops.filter((d) => d && num(d.weight) > 0 && num(d.reps) > 0).length : 0);

// --- Reconocimiento de ejercicios ---
const LIFTS = {
  bench: { ids: ['bench_press', 'bench-press'], names: ['PRESS DE BANCA', 'BENCH PRESS'], exclude: ['INCLINAD', 'DECLINAD', 'MANCUERNA', 'DUMBBELL', 'MAQUINA', 'SMITH'] },
  squat: { ids: ['barbell_squat', 'squat'], names: ['SENTADILLA', 'SQUAT'], exclude: ['BULGARA', 'BULGARIAN', 'GOBLET', 'HACK', 'MANCUERNA', 'DUMBBELL', 'MAQUINA', 'SMITH', 'SPLIT', 'PISTOL', 'SISSY'] },
  deadlift: { ids: ['deadlift'], names: ['PESO MUERTO', 'DEADLIFT'], exclude: ['MANCUERNA', 'DUMBBELL'] },
  ohp: { ids: ['overhead_press', 'overhead-press'], names: ['PRESS MILITAR', 'OVERHEAD PRESS', 'PRESS DE HOMBROS CON BARRA'], exclude: ['MANCUERNA', 'DUMBBELL', 'MAQUINA', 'SMITH'] },
  pullup: { ids: ['pull_up', 'pull-ups'], names: ['DOMINADA', 'PULL-UP', 'PULL UP', 'PULLUP'], exclude: ['ASISTID', 'MAQUINA'] },
  row: { ids: ['barbell_row', 'barbell-row'], names: ['REMO CON BARRA', 'BARBELL ROW'], exclude: [] },
  dips: { ids: ['dips'], names: ['FONDOS', 'DIPS'], exclude: ['ASISTID', 'MAQUINA', 'BANCO'] },
};

const matchesLift = (exercise, liftKey) => {
  const lift = LIFTS[liftKey];
  if (exercise?.exerciseId && lift.ids.includes(exercise.exerciseId)) return true;
  const name = normalizeExerciseString(exercise?.name || '');
  return !!name && lift.names.some((n) => name.includes(n)) && !lift.exclude.some((n) => name.includes(n));
};

const exerciseKey = (exercise) => exercise?.exerciseId || `name:${normalizeExerciseString(exercise?.name || '')}`;

// --- Series temporales: cada métrica devuelve su valor final y su evolución (no decreciente) ---
const timelineFromCumulative = (events) => {
  let value = 0;
  const timeline = [];
  events.forEach(({ date, amount }) => {
    if (!(amount > 0)) return;
    value += amount;
    timeline.push({ date, value });
  });
  return { value, timeline };
};

const timelineFromMax = (events) => {
  let value = 0;
  const timeline = [];
  events.forEach(({ date, amount }) => {
    if (amount > value) {
      value = amount;
      timeline.push({ date, value });
    }
  });
  return { value, timeline };
};

// Puntuación compuesta: el entero es el nivel alcanzado y la fracción, el avance al siguiente
const subScore = (value, thresholds) => {
  const level = thresholds.filter((t) => value >= t).length;
  if (level >= thresholds.length) return level;
  const prev = level > 0 ? thresholds[level - 1] : 0;
  const fraction = Math.max(0, Math.min(0.999, (value - prev) / (thresholds[level] - prev)));
  return level + fraction;
};

// Logro compuesto: se queda con la mejor de varias vías (p. ej. reps corporales o lastre)
const compositeMetric = (definition, events) => {
  const best = Object.fromEntries(definition.subs.map((s) => [s.key, 0]));
  let value = 0;
  const timeline = [];
  events.forEach(({ date, key, amount }) => {
    if (!(amount > best[key])) return;
    best[key] = amount;
    const score = Math.max(...definition.subs.map((s) => subScore(best[s.key], s.thresholds)));
    if (score > value) {
      value = score;
      timeline.push({ date, value });
    }
  });
  const ranked = definition.subs
    .map((s) => ({ sub: s, score: subScore(best[s.key], s.thresholds) }))
    .sort((a, b) => b.score - a.score);
  const { sub } = ranked[0];
  const level = Math.floor(value);
  const target = level < sub.thresholds.length ? sub.thresholds[level] : null;
  return {
    value, timeline,
    progress: { current: round(best[sub.key], 2), target, unit: sub.unit, label: sub.label },
  };
};

const round = (value, decimals = 0) => {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
};

// --- Métricas de entrenos ---
const workoutEvents = (workouts) => {
  const strength = workouts.filter((w) => w.type === 'strength');
  const events = {
    sessions: [], morning: [], night: [], weekend: [], sessionVolume: [], totalVolume: [],
    totalSets: [], sessionSets: [], failure: [], lightning: [], weekVolume: [],
    bench: [], squat: [], deadlift: [], ohp: [], row: [], pullup: [], dips: [],
    prTotal: [], prSession: [], progression: [], relative: [], dropDepth: [], deepDrops: [],
  };

  // Sesiones y horarios (fuerza y cardio)
  workouts.forEach((w) => {
    if (w.type === 'other') return;
    const date = w.dayId;
    events.sessions.push({ date, amount: 1 });
    const start = toClock(w.raw.startTime);
    if (start && start <= '08:30') events.morning.push({ date, amount: 1 });
    if (start && start >= '21:00') events.night.push({ date, amount: 1 });
    const weekday = weekdayOf(w.dayId);
    if (weekday === 0 || weekday === 6) events.weekend.push({ date, amount: 1 });
  });

  const weekVolumes = new Map();
  const bestOneRm = new Map();
  const firstBasicOneRm = new Map();

  strength.forEach((w) => {
    const date = w.dayId;
    let volume = 0;
    let completedSets = 0;
    let effectiveCount = 0;
    const sessionOneRm = new Map();
    const sessionLift = { bench: 0, squat: 0, deadlift: 0, ohp: 0 };

    w.exercises.forEach((exercise) => {
      const sets = setsOf(exercise);
      completedSets += sets.filter(isCompleted).length;
      const effective = effectiveSets(exercise);
      effectiveCount += effective.length;

      effective.forEach((set) => {
        volume += getSetVolume(set);
        const weight = num(set.weight);
        const reps = num(set.reps);
        if (setTypeOf(set) === 'F' || num(set.rpe) === 10) events.failure.push({ date, amount: 1 });

        // Dropsets: profundidad = drops válidos tras la serie principal
        if (set.setKind === 'dropset' || validDropCount(set) > 0) {
          const depth = validDropCount(set);
          events.dropDepth.push({ date, amount: depth });
          if (depth >= 3) events.deepDrops.push({ date, amount: 1 });
        }

        ['bench', 'squat', 'deadlift', 'ohp'].forEach((lift) => {
          if (!matchesLift(exercise, lift) || weight <= 0) return;
          events[lift].push({ date, amount: weight });
          sessionLift[lift] = Math.max(sessionLift[lift], weight);
        });
        if (matchesLift(exercise, 'row') && weight > 0 && reps >= 3) events.row.push({ date, amount: weight });
        ['pullup', 'dips'].forEach((lift) => {
          if (!matchesLift(exercise, lift)) return;
          if (weight === 0) events[lift].push({ date, key: 'reps', amount: reps });
          else if (weight > 0 && reps >= 3) events[lift].push({ date, key: 'lastre', amount: weight });
        });

        if (weight > 0) {
          const key = exerciseKey(exercise);
          sessionOneRm.set(key, Math.max(sessionOneRm.get(key) || 0, calculate1RM(weight, reps)));
        }
      });
    });

    events.sessionVolume.push({ date, amount: volume });
    events.totalVolume.push({ date, amount: volume });
    events.totalSets.push({ date, amount: completedSets });
    events.sessionSets.push({ date, amount: completedSets });

    const weekTotal = (weekVolumes.get(w.weekId) || 0) + volume;
    weekVolumes.set(w.weekId, weekTotal);
    events.weekVolume.push({ date, amount: weekTotal });

    // Sesión relámpago: 12+ series efectivas en 45 minutos o menos
    const start = toClock(w.raw.startTime);
    const end = toClock(w.raw.endTime);
    if (start && end && effectiveCount >= 12) {
      let minutes = clockMinutes(end) - clockMinutes(start);
      if (minutes < 0) minutes += 1440;
      if (minutes > 0 && minutes <= 45) events.lightning.push({ date, amount: 1 });
    }

    // PRs: un ejercicio cuenta como récord si su mejor 1RM de la sesión supera el mejor previo
    let prs = 0;
    sessionOneRm.forEach((oneRm, key) => {
      const previous = bestOneRm.get(key);
      if (previous !== undefined && oneRm > previous) prs++;
      if (previous === undefined || oneRm > previous) bestOneRm.set(key, oneRm);
    });
    events.prTotal.push({ date, amount: prs });
    events.prSession.push({ date, amount: prs });

    // Progresión: mejora del 1RM respecto a la primera sesión de cada básico
    let progression = 0;
    w.exercises.forEach((exercise) => {
      ['bench', 'squat', 'deadlift', 'ohp'].forEach((lift) => {
        if (!matchesLift(exercise, lift)) return;
        const best = Math.max(0, ...effectiveSets(exercise).map((s) => calculate1RM(s.weight, s.reps)));
        if (best <= 0) return;
        const first = firstBasicOneRm.get(lift);
        if (!first) {
          firstBasicOneRm.set(lift, { dayId: w.dayId, value: best });
        } else if (first.dayId === w.dayId) {
          first.value = Math.max(first.value, best);
        } else {
          progression = Math.max(progression, ((best - first.value) / first.value) * 100);
        }
      });
    });
    events.progression.push({ date, amount: round(progression, 1) });

    events.relative.push({ date, lifts: sessionLift });
  });

  return events;
};

// Fuerza relativa: mejor levantamiento de la sesión ÷ pesaje más cercano a esa fecha
const relativeEvents = (relative, weightLogs) => {
  const logs = (Array.isArray(weightLogs) ? weightLogs : [])
    .map((e) => ({ date: isDayId(e?.date) ? e.date : isDayId(e?.id) ? e.id : null, weight: num(e?.weight) }))
    .filter((e) => e.date && e.weight > 0)
    .sort((a, b) => a.date.localeCompare(b.date));
  if (!logs.length) return [];
  const bodyWeightOn = (dayId) => {
    const target = idToUtc(dayId);
    let best = logs[0];
    logs.forEach((log) => {
      if (Math.abs(idToUtc(log.date) - target) < Math.abs(idToUtc(best.date) - target)) best = log;
    });
    return best.weight;
  };
  const events = [];
  relative.forEach(({ date, lifts }) => {
    ['squat', 'bench', 'deadlift'].forEach((key) => {
      if (lifts[key] > 0) events.push({ date, key, amount: round(lifts[key] / bodyWeightOn(date), 3) });
    });
  });
  return events;
};

// Vacío muscular: niveles I-III por profundidad de drops; IV con 10 series de 3+ drops
const dropsetMetric = (depthEvents, deepEvents) => {
  const depths = [2, 3, 4];
  const merged = [
    ...depthEvents.map((e) => ({ ...e, kind: 'depth' })),
    ...deepEvents.map((e) => ({ ...e, kind: 'deep' })),
  ];
  let maxDepth = 0;
  let deep = 0;
  let value = 0;
  const timeline = [];
  const scoreOf = () => {
    const level = depths.filter((d) => maxDepth >= d).length;
    if (level >= 3) return deep >= 10 ? 4 : 3 + Math.min(0.999, deep / 10);
    const prev = level > 0 ? depths[level - 1] : 0;
    return level + Math.max(0, Math.min(0.999, (maxDepth - prev) / (depths[level] - prev)));
  };
  // Eventos en orden cronológico estable (ambos vienen ya ordenados por entreno)
  merged.sort((a, b) => a.date.localeCompare(b.date));
  merged.forEach((e) => {
    if (e.kind === 'depth') maxDepth = Math.max(maxDepth, e.amount);
    else deep += 1;
    const score = scoreOf();
    if (score > value) {
      value = score;
      timeline.push({ date: e.date, value });
    }
  });
  const level = Math.floor(value);
  const progress = level < 3
    ? { current: maxDepth, target: depths[level], unit: 'drops', label: 'Profundidad máxima' }
    : { current: deep, target: level >= 4 ? null : 10, unit: 'series', label: 'Series con 3+ drops' };
  return { value, timeline, progress };
};

// --- Báscula: racha máxima de días consecutivos con pesaje ---
const weightStreakMetric = (weightLogs) => {
  const ids = [...new Set((Array.isArray(weightLogs) ? weightLogs : [])
    .map((e) => (isDayId(e?.date) ? e.date : isDayId(e?.id) ? e.id : null))
    .filter(Boolean))].sort();
  let run = 0;
  let value = 0;
  let previous = null;
  const timeline = [];
  ids.forEach((id) => {
    run = previous && shiftDayId(previous, 1) === id ? run + 1 : 1;
    previous = id;
    if (run > value) {
      value = run;
      timeline.push({ date: id, value });
    }
  });
  return { value, timeline };
};

// --- Plan: semanas cerradas según la versión del plan vigente en cada una ---
// Sin versiones guardadas se usa el plan actual; si hay versiones, manda la última anterior o igual al lunes.
const planResolver = (weeklyPlan, planVersions) => {
  const withStart = (plan) => ({ ...plan, startDate: plan.startDate || BASELINE_MONDAY });
  const versions = (Array.isArray(planVersions) ? planVersions : [])
    .filter((v) => isDayId(v?.id) && v.weeks)
    .map((v) => ({ id: v.id, plan: withStart(v) }))
    .sort((a, b) => a.id.localeCompare(b.id));
  if (versions.length > 0) return (monday) => versions.findLast((v) => v.id <= monday)?.plan ?? null;
  return () => (weeklyPlan ? withStart(weeklyPlan) : null);
};

const preparePlanWeeks = ({ weeklyPlan, planVersions, protections, workouts, todayId }) => {
  const sessions = workouts.filter((w) => w.type !== 'other');
  if (sessions.length === 0) return [];
  const planFor = planResolver(weeklyPlan, planVersions);
  const strengthDays = new Set();
  const byWeek = new Map();
  sessions.forEach((w) => {
    if (!byWeek.has(w.weekId)) byWeek.set(w.weekId, { total: 0, strength: 0 });
    const count = byWeek.get(w.weekId);
    count.total += 1;
    // Como en la racha, el cardio no cubre la cuota del plan
    if (w.type === 'cardio') return;
    count.strength += 1;
    strengthDays.add(w.dayId);
  });
  const protectedDays = new Set((Array.isArray(protections) ? protections : [])
    .map((p) => (isDayId(p?.date) ? p.date : isDayId(p?.id) ? p.id : null))
    .filter((id) => id && !strengthDays.has(id)));

  const weeks = [];
  // El historial empieza en el primer entreno; solo cuentan semanas terminadas y con días de plan
  for (let id = [...byWeek.keys()].sort()[0]; shiftDayId(id, 7) <= todayId; id = shiftDayId(id, 7)) {
    const plan = planFor(id);
    const days = Array.from({ length: 7 }, (_, i) => shiftDayId(id, i));
    // Antes de la fecha de inicio no había plan que cumplir
    if (!plan || shiftDayId(id, 6) < plan.startDate) continue;
    const scheduled = days.filter((day) => getAssignedRoutineIdForDate(plan, day)).length;
    if (scheduled === 0) continue;
    const active = plan.pendingPlan?.effectiveFrom <= id ? plan.pendingPlan.plan : plan;
    const deload = normalizeWeeklyPlan(active).weeks[getCurrentCycleWeek(plan, id)]?.deload === true;
    const target = deload ? Math.ceil(scheduled / 2) : scheduled;
    const done = byWeek.get(id) || { total: 0, strength: 0 };
    const shielded = Math.min(days.filter((day) => protectedDays.has(day)).length, Math.max(0, target - done.strength));
    weeks.push({
      id, sunday: days[6], scheduled, target, deload, shielded,
      sessions: done.total, strength: done.strength,
      completed: done.strength + shielded >= target,
    });
  }
  return weeks;
};

// Racha máxima de semanas que cumplen `isClean`; las semanas sin días de plan no cortan ni suman
const weekStreakMetric = (weeks, isClean) => {
  let run = 0;
  let value = 0;
  const timeline = [];
  weeks.forEach((week) => {
    run = isClean(week) ? run + 1 : 0;
    if (run > value) {
      value = run;
      timeline.push({ date: week.sunday, value });
    }
  });
  return { value, timeline };
};

// --- Ensamblado ---
const levelInfo = (definition, metric) => {
  const { thresholds } = definition;
  const level = thresholds.filter((t) => metric.value >= t).length;
  const levelDates = thresholds.slice(0, level).map((t) => metric.timeline.find((p) => p.value >= t)?.date ?? null);
  const nextThreshold = level < thresholds.length ? thresholds[level] : null;
  const progress = metric.progress || {
    current: metric.value, target: nextThreshold, unit: definition.unit, label: null,
  };
  const ratio = progress.target == null ? 1 : progress.target > 0 ? Math.max(0, Math.min(1, progress.current / progress.target)) : 0;
  return {
    id: definition.id, family: definition.family, level, maxLevel: thresholds.length,
    value: metric.value, levelDates, nextThreshold,
    current: progress.current, target: progress.target, unit: progress.unit, progressLabel: progress.label,
    ratio,
  };
};

const evaluateTree = (results) => {
  const levelOf = (id) => results[id]?.level ?? 0;
  const nameOf = (id) => ACHIEVEMENTS_BY_ID[id]?.name ?? id;
  const roman = (level) => LEVELS[level - 1]?.roman ?? String(level);
  const unlocked = {};
  const nodes = TREE_NODES.map((node) => {
    const { requires } = node;
    const requirements = [];
    if (requires.after) {
      const previous = TREE_NODES.find((n) => n.id === requires.after);
      requirements.push({ text: `Nodo previo: ${previous?.name ?? requires.after}`, met: !!unlocked[requires.after] });
    }
    (requires.all || []).forEach(([id, level]) => {
      requirements.push({ text: `${nameOf(id)} · nivel ${roman(level)}`, met: levelOf(id) >= level });
    });
    if (requires.anyOf) {
      const { count, level, ids } = requires.anyOf;
      const done = ids.filter((id) => levelOf(id) >= level).length;
      const scope = count === 1 ? 'Cualquiera de' : `${count} de`;
      requirements.push({
        text: `${scope} ${ids.map(nameOf).join(', ')} · nivel ${roman(level)} (${Math.min(done, count)}/${count})`,
        met: done >= count,
      });
    }
    if (requires.nodes) {
      const { count, ids } = requires.nodes;
      const done = ids.filter((id) => unlocked[id]).length;
      const names = ids.map((id) => TREE_NODES.find((n) => n.id === id)?.name ?? id);
      requirements.push({ text: `${count} de los nodos finales: ${names.join(', ')} (${Math.min(done, count)}/${count})`, met: done >= count });
    }
    if (requires.levelCount) {
      const { count, level } = requires.levelCount;
      const done = Object.values(results).filter((r) => r.level >= level).length;
      requirements.push({ text: `${count} logros en nivel ${roman(level)} (${Math.min(done, count)}/${count})`, met: done >= count });
    }
    const isUnlocked = requirements.every((r) => r.met);
    unlocked[node.id] = isUnlocked;
    return { id: node.id, branch: node.branch, name: node.name, reward: node.reward, requirements, unlocked: isUnlocked };
  });
  return { nodes, unlockedCount: nodes.filter((n) => n.unlocked).length, total: nodes.length };
};

/**
 * Evalúa todos los logros desde el historial completo.
 * @returns {{ achievements: Object<string, object>, list: object[], tree: object, summary: object }}
 */
export function evaluateAchievements({ workouts = [], weightLogs = [], protections = [], weeklyPlan = null, planVersions = [], now } = {}) {
  const nowDate = toDate(now) || new Date(0);
  const todayId = toMadridDateId(nowDate);
  const prepared = prepareWorkouts(workouts).filter((w) => w.dayId <= todayId);
  const events = workoutEvents(prepared);
  const cardio = prepared.filter((w) => w.type === 'cardio');
  const cardioEvents = (pick) => cardio.map((w) => ({ date: w.dayId, amount: num(pick(w.cardio)) }));

  const weeks = preparePlanWeeks({ weeklyPlan, planVersions, protections, workouts: prepared, todayId });

  const metrics = {
    disciplina_de_acero: timelineFromCumulative(events.sessions),
    fuego_semanal: weekStreakMetric(weeks, (w) => w.completed),
    arquitecto_del_habito: timelineFromCumulative(weeks.map((w) => ({ date: w.sunday, amount: w.sessions >= w.scheduled ? 1 : 0 }))),
    maestro_de_la_descarga: timelineFromCumulative(weeks
      .filter((w) => w.deload && w.strength >= w.target)
      .map((w) => ({ date: w.sunday, amount: 1 }))),
    escudo_tactico: timelineFromCumulative(weeks.map((w) => ({ date: w.sunday, amount: w.shielded }))),
    madrugon_espartano: timelineFromCumulative(events.morning),
    bascula_implacable: weightStreakMetric(weightLogs),
    trono_de_banca: timelineFromMax(events.bench),
    pilar_de_la_tierra: timelineFromMax(events.squat),
    levantamiento_ancestral: timelineFromMax(events.deadlift),
    boveda_celeste: timelineFromMax(events.ohp),
    gravedad_cero: compositeMetric(ACHIEVEMENTS_BY_ID.gravedad_cero, events.pullup),
    traccion_pesada: timelineFromMax(events.row),
    bastion_de_fondos: compositeMetric(ACHIEVEMENTS_BY_ID.bastion_de_fondos, events.dips),
    leviatan_del_volumen: timelineFromMax(events.sessionVolume),
    forja_milenaria: timelineFromCumulative(events.totalSets),
    tonelaje_titanico: timelineFromCumulative(events.totalVolume),
    semana_de_acero: timelineFromMax(events.weekVolume),
    densidad_implacable: timelineFromMax(events.sessionSets),
    devorador_de_asfalto: timelineFromMax(cardioEvents((c) => c.distance)),
    resistencia_zenith: timelineFromCumulative(cardioEvents((c) => c.duration)),
    combustion_activa: timelineFromMax(cardioEvents((c) => c.calories)),
    cadencia_infinita: timelineFromCumulative(cardioEvents((c) => c.steps)),
    zona_aerobica_prolongada: timelineFromMax(cardioEvents((c) => (num(c.heartRate) >= 110 ? c.duration : 0))),
    cazador_de_records: timelineFromCumulative(events.prTotal),
    tormenta_de_prs: timelineFromMax(events.prSession),
    progresion_exponencial: timelineFromMax(events.progression),
    fuerza_relativa_titan: compositeMetric(ACHIEVEMENTS_BY_ID.fuerza_relativa_titan, relativeEvents(events.relative, weightLogs)),
    guardia_nocturna: timelineFromCumulative(events.night),
    guerrero_del_fin_de_semana: timelineFromCumulative(events.weekend),
    vacio_muscular: dropsetMetric(events.dropDepth, events.deepDrops),
    al_limite_del_fallo: timelineFromCumulative(events.failure),
    sesion_relampago: timelineFromCumulative(events.lightning),
  };

  const list = ACHIEVEMENTS.map((definition) => levelInfo(definition, metrics[definition.id] || { value: 0, timeline: [] }));
  const achievements = Object.fromEntries(list.map((r) => [r.id, r]));
  const tree = evaluateTree(achievements);
  return {
    achievements, list, tree,
    summary: {
      unlocked: list.filter((r) => r.level > 0).length,
      total: list.length,
      levels: list.reduce((sum, r) => sum + r.level, 0),
      maxLevels: list.reduce((sum, r) => sum + r.maxLevel, 0),
    },
  };
}

// Niveles alcanzados que aún no se han enseñado (uno por logro, con el nivel más alto)
export function getUnseenLevels(result, seen = {}) {
  return (result?.list || [])
    .filter((r) => r.level > num(seen?.[r.id]))
    .map((r) => ({ id: r.id, level: r.level, previousLevel: num(seen?.[r.id]) }));
}

// Mapa de vistos actualizado: nunca baja un nivel ya visto
export function mergeSeen(seen = {}, result) {
  const next = {};
  Object.entries(seen || {}).forEach(([id, level]) => {
    if (ACHIEVEMENTS_BY_ID[id] && num(level) > 0) next[id] = num(level);
  });
  (result?.list || []).forEach((r) => {
    if (r.level > (next[r.id] || 0)) next[r.id] = r.level;
  });
  return next;
}
