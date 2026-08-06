export const MAX_DROPS_PER_SET = 5;

export function normalizeDrop(drop) {
  if (!drop) return null;
  return {
    id: drop.id || crypto.randomUUID(),
    weight: typeof drop.weight === 'number' ? drop.weight : 0,
    reps: typeof drop.reps === 'number' ? drop.reps : 0,
    rpe: typeof drop.rpe === 'number' ? drop.rpe : null,
    timestamp: typeof drop.timestamp === 'string' ? drop.timestamp : null,
  };
}

export function normalizeSet(set) {
  if (!set) return null;
  return {
    ...set,
    drops: Array.isArray(set.drops) ? set.drops.map(normalizeDrop) : [],
  };
}

export function getValidDrops(set) {
  if (!set || !Array.isArray(set.drops)) return [];
  return set.drops.filter((d) => d && d.weight > 0 && d.reps > 0);
}

export function getSetSegments(set, options = { includeMain: true }) {
  if (!set) return [];
  const validDrops = getValidDrops(set);
  
  if (options.includeMain) {
    return [set, ...validDrops];
  }
  return validDrops;
}

export function getSetVolume(set) {
  if (!set) return 0;
  
  // Calculate main set volume if valid
  let volume = 0;
  if (set.weight > 0 && set.reps > 0) {
    volume += set.weight * set.reps;
  }
  
  // Add drops volume
  const validDrops = getValidDrops(set);
  for (const drop of validDrops) {
    volume += drop.weight * drop.reps;
  }
  
  return volume;
}

export function getSetReps(set) {
  if (!set) return 0;
  
  let reps = 0;
  if (set.reps > 0) {
    reps += set.reps;
  }
  
  const validDrops = getValidDrops(set);
  for (const drop of validDrops) {
    reps += drop.reps;
  }
  
  return reps;
}

export function getExerciseVolume(exercise) {
  if (!exercise || !Array.isArray(exercise.sets)) return 0;
  
  return exercise.sets.reduce((total, set) => total + getSetVolume(set), 0);
}

export function getExerciseReps(exercise) {
  if (!exercise || !Array.isArray(exercise.sets)) return 0;
  
  return exercise.sets.reduce((total, set) => total + getSetReps(set), 0);
}

export function isMainSetEligibleForPR(set) {
  if (!set) return false;
  
  // Calentamientos no son elegibles
  if (set.setType === 'W') return false;
  
  // 0 kg x 0 reps no es elegible
  if (set.weight === 0 && set.reps === 0) return false;
  
  return true;
}

export function getSetCompletionTimestamp(set) {
  if (!set) return null;
  
  const validDrops = getValidDrops(set);
  if (validDrops.length > 0) {
    // Último drop válido con timestamp, o sino buscar anterior
    for (let i = validDrops.length - 1; i >= 0; i--) {
      if (validDrops[i].timestamp) {
        return validDrops[i].timestamp;
      }
    }
  }
  
  return set.timestamp || null;
}

// Opcional utilidades de estado de drop (dropSet.js) integradas aqui o separadas, 
// el plan sugería que puede ir en utils/dropSet.js o setMetrics.js. Las pondré aquí para tener menos archivos compartidos de utilidades o mejor separarlo como dijo.
// "Añadir también src/utils/dropSet.js si se quiere separar..."
