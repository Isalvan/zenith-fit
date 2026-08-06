import { MAX_DROPS_PER_SET, normalizeSet } from './setMetrics';

export function createEmptyDrop(base = {}) {
  return {
    id: crypto.randomUUID(),
    weight: base.weight !== undefined ? base.weight : '',
    reps: base.reps !== undefined ? base.reps : '',
    rpe: base.rpe !== undefined ? base.rpe : '',
    targetRpe: base.targetRpe !== undefined ? base.targetRpe : '',
  };
}

export function createNewDropset(baseSet = {}) {
  const setType = baseSet.setType === 'W' ? 'R' : (baseSet.setType || 'R');
  return {
    id: baseSet.id || crypto.randomUUID(),
    setKind: 'dropset',
    setType,
    weight: baseSet.weight !== undefined ? baseSet.weight : '',
    reps: baseSet.reps !== undefined ? baseSet.reps : '',
    rpe: baseSet.rpe !== undefined ? baseSet.rpe : '',
    targetRpe: baseSet.targetRpe !== undefined ? baseSet.targetRpe : '',
    timestamp: null,
    drops: [createEmptyDrop()]
  };
}

export function addDropToSet(set) {
  if (!set) return set;
  const norm = normalizeSet(set);
  const currentDrops = Array.isArray(norm.drops) ? norm.drops : [];

  if (currentDrops.length >= MAX_DROPS_PER_SET) {
    return norm;
  }

  return {
    ...norm,
    setKind: 'dropset',
    drops: [...currentDrops, createEmptyDrop()]
  };
}

export function updateDropInSet(set, dropId, patch) {
  if (!set || !Array.isArray(set.drops)) return set;
  const norm = normalizeSet(set);

  return {
    ...norm,
    drops: norm.drops.map(drop =>
      drop.id === dropId ? { ...drop, ...patch } : drop
    )
  };
}

export function removeDropFromSet(set, dropId) {
  if (!set || !Array.isArray(set.drops)) return set;
  const norm = normalizeSet(set);

  // No permitir que una dropset se quede sin D1. Para convertir a normal debe cambiarse explícitamente el setKind.
  if (norm.setKind === 'dropset' && norm.drops.length <= 1) {
    return norm;
  }

  return {
    ...norm,
    drops: norm.drops.filter(drop => drop.id !== dropId)
  };
}

export function hasPartialDrop(set) {
  if (!set || !Array.isArray(set.drops)) return false;

  return set.drops.some(drop => {
    const hasWeight = (drop.weight !== '' && drop.weight !== null && drop.weight !== undefined && Number(drop.weight) > 0);
    const hasReps = (drop.reps !== '' && drop.reps !== null && drop.reps !== undefined && Number(drop.reps) > 0);

    return (hasWeight && !hasReps) || (!hasWeight && hasReps);
  });
}
