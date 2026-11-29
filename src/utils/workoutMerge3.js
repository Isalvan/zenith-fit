import { normalizeSet, getExerciseVolume } from './setMetrics';
import { canonicalizeExerciseSnapshot, normalizeExerciseString } from './exerciseResolution';

const headers = ['notes', 'startTime', 'endTime'];

export function captureWorkoutBase(workout) {
  // La copia también debe sobrevivir a la serialización de la cola local.
  return JSON.parse(JSON.stringify(Object.fromEntries(
    ['exercises', ...headers, 'updatedAt', 'version'].filter(key => workout[key] !== undefined).map(key => [key, workout[key]])
  )));
}

export function sameWorkoutVersion(a, b) {
  const parts = value => value == null ? null : (typeof value === 'object'
    ? [value.seconds ?? value._seconds, value.nanoseconds ?? value._nanoseconds ?? 0] : value);
  return JSON.stringify(parts(a)) === JSON.stringify(parts(b));
}

function comparable(value) {
  if (Array.isArray(value)) return value.map(comparable);
  if (value && typeof value === 'object') return Object.fromEntries(
    Object.keys(value).filter(key => key !== 'id' && value[key] !== undefined).sort().map(key => [key, comparable(value[key])])
  );
  return value;
}

const equal = (a, b) => JSON.stringify(comparable(a)) === JSON.stringify(comparable(b));
const choose = (base, mine, theirs) => equal(base, mine) ? theirs : mine;

function setValue(set) {
  if (!set) return set;
  // IDs deterministas: normalizeSet no debe introducir azar en una utilidad pura.
  const drops = set.drops?.length ? set.drops : (set.setKind === 'dropset' ? [{}] : []);
  const norm = normalizeSet({ ...set, id: 'set', drops: drops.map(drop => ({ ...drop, id: 'drop' })) });
  const number = value => value === '' || value == null ? null : Number(value);
  return {
    ...norm, weight: Number(norm.weight) || 0, reps: Number(norm.reps) || 0,
    rpe: number(norm.rpe), targetRpe: number(norm.targetRpe),
    effortScale: norm.effortScale || 'RPE', completedAt: norm.completedAt ?? null,
    drops: norm.drops.map(drop => ({ ...drop, weight: Number(drop.weight) || 0, reps: Number(drop.reps) || 0,
      rpe: number(drop.rpe), targetRpe: number(drop.targetRpe) }))
  };
}

const sameSet = (a, b) => equal(setValue(a), setValue(b));
const exerciseValue = ex => ex && { ...canonicalizeExerciseSnapshot(ex), sets: (ex.sets || []).map(setValue) };
const sameExercise = (a, b) => equal(exerciseValue(a), exerciseValue(b));

function exerciseMap(exercises = []) {
  const occurrences = new Map();
  return new Map(exercises.map(ex => {
    const canonical = canonicalizeExerciseSnapshot(ex);
    const identity = canonical.exerciseId || normalizeExerciseString(ex.name);
    const occurrence = occurrences.get(identity) || 0;
    occurrences.set(identity, occurrence + 1);
    return [`${identity}:${occurrence}`, ex];
  }));
}

export function workoutConflictMessage(count) {
  return `Se fusionaron cambios hechos desde otro sitio (${count} series en conflicto: se mantuvo tu versión)`;
}

export function mergeWorkout3(base, mine, theirs) {
  let conflicts = 0;
  const b = exerciseMap(base.exercises), m = exerciseMap(mine.exercises), t = exerciseMap(theirs.exercises);
  const exercises = [];
  for (const key of new Set([...m.keys(), ...t.keys(), ...b.keys()])) {
    const before = b.get(key), own = m.get(key), other = t.get(key);
    if (!before) {
      if (own) exercises.push(own);
      if (other && !sameExercise(own, other)) exercises.push(other);
      continue;
    }
    if (!own || !other) {
      const survivor = own || other;
      if (survivor && !sameExercise(before, survivor)) exercises.push(survivor);
      continue;
    }
    const sets = [];
    const bs = before.sets || [], ms = own.sets || [], ts = other.sets || [];
    for (let i = 0; i < Math.max(bs.length, ms.length, ts.length); i++) {
      if (!bs[i]) {
        if (ms[i]) sets.push(ms[i]);
        if (ts[i] && !sameSet(ms[i], ts[i])) sets.push(ts[i]);
      } else if (!ms[i] || !ts[i]) {
        const survivor = ms[i] || ts[i];
        if (survivor && !sameSet(bs[i], survivor)) sets.push(survivor);
      } else {
        const ownChanged = !sameSet(bs[i], ms[i]);
        if (ownChanged && !sameSet(bs[i], ts[i]) && !sameSet(ms[i], ts[i])) conflicts++;
        sets.push(ownChanged ? ms[i] : ts[i]);
      }
    }
    const merged = {};
    for (const field of new Set([...Object.keys(other), ...Object.keys(own)])) {
      if (field === 'sets') continue;
      const value = choose(before[field], own[field], other[field]);
      if (value !== undefined) merged[field] = value;
    }
    exercises.push({ ...merged, sets });
  }
  const data = { ...mine, exercises };
  for (const field of headers) {
    const value = choose(base[field] ?? null, mine[field] ?? null, theirs[field] ?? null);
    data[field] = value;
  }
  if ('totalVolume' in mine || 'totalVolume' in theirs) data.totalVolume = exercises.reduce((sum, ex) => sum + getExerciseVolume(ex), 0);
  return { data, conflicts };
}
