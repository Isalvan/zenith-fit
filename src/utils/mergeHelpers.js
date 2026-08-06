import { getSetVolume, normalizeSet } from './setMetrics';

/**
 * Compara si dos series son idénticas en su estructura completa (setKind, setType, principal, targetRpe y drops).
 */
export function areSetsIdentical(setA, setB) {
  if (!setA && !setB) return true;
  if (!setA || !setB) return false;

  const normA = normalizeSet(setA);
  const normB = normalizeSet(setB);

  if (normA.setKind !== normB.setKind) return false;
  if (normA.setType !== normB.setType) return false;
  if (Number(normA.weight) !== Number(normB.weight)) return false;
  if (Number(normA.reps) !== Number(normB.reps)) return false;
  if (normA.rpe !== normB.rpe) return false;
  if (normA.targetRpe !== normB.targetRpe) return false;

  const dropsA = normA.drops || [];
  const dropsB = normB.drops || [];
  if (dropsA.length !== dropsB.length) return false;

  for (let i = 0; i < dropsA.length; i++) {
    const dA = dropsA[i];
    const dB = dropsB[i];
    if (Number(dA.weight) !== Number(dB.weight)) return false;
    if (Number(dA.reps) !== Number(dB.reps)) return false;
    if (dA.rpe !== dB.rpe) return false;
    if (dA.targetRpe !== dB.targetRpe) return false;
  }

  return true;
}

/**
 * Propone la serie elegida entre sA y sB basándose en el volumen total del bloque completo (principal + drops).
 * Si los bloques difieren en volumen o drops, registra conflicto.
 * Si hay empate de volumen > 0, se aplica el criterio determinista de preferir la opción A.
 */
export function resolveSetConflict(sA, sB) {
  if (sA && !sB) return { chosen: { ...sA, _source: 'A' }, isConflict: false };
  if (sB && !sA) return { chosen: { ...sB, _source: 'B' }, isConflict: false };

  const volA = getSetVolume(sA);
  const volB = getSetVolume(sB);

  if (volA > 0 && volB === 0) return { chosen: { ...sA, _source: 'A' }, isConflict: false };
  if (volB > 0 && volA === 0) return { chosen: { ...sB, _source: 'B' }, isConflict: false };

  if (volA > 0 && volB > 0) {
    const identical = areSetsIdentical(sA, sB);
    if (identical) {
      return { chosen: { ...sA, _source: 'A' }, isConflict: false };
    } else {
      // Bloques distintos: Conflicto. Criterio determinista: mayor volumen total, o A si empatan.
      const chosenSource = volA >= volB ? 'A' : 'B';
      const chosenSet = chosenSource === 'A' ? sA : sB;
      const chosen = {
        ...chosenSet,
        _source: chosenSource,
        _hasConflict: true,
        _conflictDesc: `A (${volA}kg vol) vs B (${volB}kg vol)`
      };
      return { chosen, isConflict: true };
    }
  }

  return { chosen: { ...sA, _source: 'A' }, isConflict: false };
}
