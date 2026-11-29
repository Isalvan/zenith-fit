import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const store = vi.hoisted(() => ({ lists: {}, docs: {} }));

vi.mock('../../firebase', () => ({ db: {} }));
vi.mock('firebase/firestore', () => {
  const pathOf = (parent, segments) => [parent?.path, ...segments].filter(Boolean).join('/');
  const snapshot = (path) => ({ exists: () => store.docs[path] !== undefined, data: () => store.docs[path] });
  return {
    doc: (parent, ...segments) => ({ path: pathOf(parent, segments) }),
    collection: (parent, ...segments) => ({ path: pathOf(parent, segments) }),
    query: (ref) => ref,
    where: () => null,
    getDocs: vi.fn(async (ref) => ({ docs: (store.lists[ref.path] || []).map((item) => ({ id: item.id, data: () => item })) })),
    getDoc: vi.fn(async (ref) => snapshot(ref.path)),
    setDoc: vi.fn(async (ref, data) => { store.docs[ref.path] = data; }),
  };
});

import { setDoc } from 'firebase/firestore';
import { checkAchievements } from '../achievementTracker';
import { resetCelebrations, subscribeCelebrations } from '../achievements/celebrations';

const SEEN_PATH = 'users/u1/stats/achievements';
const benchWorkout = (id, kg) => ({
  id, userId: 'u1', sessionType: 'strength', date: new Date('2026-09-01T08:00:00Z'),
  exercises: [{ name: 'Press de banca', sets: [{ weight: kg, reps: 5, setType: 'R' }] }],
});

describe('checkAchievements', () => {
  let celebrated;

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-10-21T10:00:00Z'));
    store.lists = { workouts: [benchWorkout('w1', 92)] };
    store.docs = {};
    vi.mocked(setDoc).mockClear();
    resetCelebrations();
    celebrated = [];
    subscribeCelebrations((items) => celebrated.push(...items));
  });

  afterEach(() => vi.useRealTimers());

  it('detecta niveles nuevos, los celebra y guarda solo lo visto', async () => {
    store.docs[SEEN_PATH] = { seen: { trono_de_banca: 1 } };
    const fresh = await checkAchievements('u1', benchWorkout('w1', 92));
    expect(fresh).toEqual([{ id: 'trono_de_banca', level: 2, previousLevel: 1 }]);
    expect(celebrated).toEqual(fresh);
    expect(setDoc).toHaveBeenCalledTimes(1);
    expect(store.docs[SEEN_PATH]).toEqual({ seen: { trono_de_banca: 2 } });
  });

  it('no repite la celebración de niveles ya vistos', async () => {
    store.docs[SEEN_PATH] = { seen: {} };
    await checkAchievements('u1', benchWorkout('w1', 92));
    expect(celebrated).toHaveLength(1);
    const again = await checkAchievements('u1', benchWorkout('w1', 92));
    expect(again).toBeNull();
    expect(celebrated).toHaveLength(1);
    expect(setDoc).toHaveBeenCalledTimes(1);
  });

  it('añade el entreno recién guardado si la lectura aún no lo trae', async () => {
    store.docs[SEEN_PATH] = { seen: { trono_de_banca: 2 } };
    const fresh = await checkAchievements('u1', benchWorkout('w2', 112));
    expect(fresh).toEqual([{ id: 'trono_de_banca', level: 3, previousLevel: 2 }]);
  });

  it('la primera vez da por visto el historial y borra los contadores antiguos', async () => {
    store.docs[SEEN_PATH] = { sessions_total: 40, unlocked_ids: ['ton_club'], prs_beaten_count: 3 };
    const fresh = await checkAchievements('u1', benchWorkout('w1', 92));
    expect(fresh).toBeNull();
    expect(celebrated).toEqual([]);
    expect(store.docs[SEEN_PATH]).toEqual({ seen: { trono_de_banca: 2 } });
  });

  it('no hace nada sin usuario', async () => {
    expect(await checkAchievements(null, {})).toBeNull();
    expect(setDoc).not.toHaveBeenCalled();
  });
});
