// Canal mínimo entre checkAchievements y la celebración montada en App.
// Si aún no hay nadie escuchando, los niveles esperan a que se monte.
const listeners = new Set();
let pending = [];

export const subscribeCelebrations = (listener) => {
  listeners.add(listener);
  if (pending.length) {
    const queued = pending;
    pending = [];
    listener(queued);
  }
  return () => listeners.delete(listener);
};

export const celebrateAchievements = (items) => {
  if (!Array.isArray(items) || items.length === 0) return;
  if (listeners.size === 0) {
    pending = [...pending, ...items];
    return;
  }
  listeners.forEach((listener) => listener(items));
};

// Solo para tests
export const resetCelebrations = () => {
  listeners.clear();
  pending = [];
};
