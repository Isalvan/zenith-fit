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
import { addDaysToDateId, daysBetweenDateIds } from '../dateUtils';
import { setDataSource } from '../../data/source';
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

  afterEach(() => {
    setDataSource('firestore');
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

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

  it('desbloquea Escudo Táctico con justificantes antiguos en tramos desde la primera semana', async () => {
    setDataSource('api');
    const protections = ['2024-01-02', '2024-01-01'].map((date) => ({ id: date, date, reason: 'sick' }));
    const plan = { weeks_count: 1, start_date: '2024-01-01', weeks: [{ 1: 'r1', 2: 'r1', 3: 'r1' }] };
    const ranges = [];
    vi.stubGlobal('fetch', vi.fn(async (url, init) => {
      const { pathname, searchParams } = new URL(url, 'http://localhost');
      let payload;
      if (pathname.endsWith('/sanctum/csrf-cookie')) return { status: 204, ok: true };
      if (pathname.endsWith('/streak-protections')) {
        const from = searchParams.get('from');
        const to = searchParams.get('to');
        ranges.push({ from, to });
        if (daysBetweenDateIds(from, to) > 399) return { status: 422, ok: false, text: async () => '{}' };
        payload = { data: protections.filter(({ date }) => date >= from && date <= to) };
      } else if (pathname.endsWith('/workouts')) {
        payload = { data: [{ id: 'old', session_type: 'strength', started_at: '2024-01-03T10:00:00Z' }] };
      } else if (pathname.endsWith('/plan')) {
        payload = { data: plan };
      } else if (pathname.endsWith('/achievements/seen')) {
        payload = init.method === 'PUT' ? JSON.parse(init.body) : { seen: {} };
      } else if (/\/(exercises|body-weight|plan\/versions)$/.test(pathname)) {
        payload = { data: [] };
      } else {
        throw new Error(`Petición inesperada: ${pathname}`);
      }
      return { status: 200, ok: true, text: async () => JSON.stringify(payload) };
    }));

    expect(await checkAchievements('u1')).toContainEqual({ id: 'escudo_tactico', level: 1, previousLevel: 0 });
    expect(ranges.length).toBeGreaterThan(1);
    expect(ranges[0].to).toBe('2026-10-21');
    expect(ranges.at(-1).from).toBe('2024-01-01');
    ranges.forEach(({ from, to }, index) => {
      expect(daysBetweenDateIds(from, to)).toBeLessThanOrEqual(399);
      if (index > 0) expect(to).toBe(addDaysToDateId(ranges[index - 1].from, -1));
    });
  });
});
