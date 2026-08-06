import { MAX_DROPS_PER_SET } from './setMetrics';

export function createEmptyDrop() {
  return {
    id: crypto.randomUUID(),
    weight: '',
    reps: '',
    rpe: '',
    timestamp: null
  };
}

export function addDropToSet(set) {
  if (!set) return set;
  
  const currentDrops = Array.isArray(set.drops) ? set.drops : [];
  if (currentDrops.length >= MAX_DROPS_PER_SET) {
    return set;
  }
  
  return {
    ...set,
    drops: [...currentDrops, createEmptyDrop()]
  };
}

export function updateDropInSet(set, dropId, patch) {
  if (!set || !Array.isArray(set.drops)) return set;
  
  return {
    ...set,
    drops: set.drops.map(drop => 
      drop.id === dropId ? { ...drop, ...patch } : drop
    )
  };
}

export function removeDropFromSet(set, dropId) {
  if (!set || !Array.isArray(set.drops)) return set;
  
  return {
    ...set,
    drops: set.drops.filter(drop => drop.id !== dropId)
  };
}

export function hasPartialDrop(set) {
  if (!set || !Array.isArray(set.drops)) return false;
  
  return set.drops.some(drop => {
    const hasWeight = typeof drop.weight === 'number' && drop.weight > 0 || (typeof drop.weight === 'string' && drop.weight.trim() !== '');
    const hasReps = typeof drop.reps === 'number' && drop.reps > 0 || (typeof drop.reps === 'string' && drop.reps.trim() !== '');
    
    // Si tiene peso pero no reps, o tiene reps pero no peso, es parcial
    return (hasWeight && !hasReps) || (!hasWeight && hasReps);
  });
}
