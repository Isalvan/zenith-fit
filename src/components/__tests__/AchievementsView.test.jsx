// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';

const mocks = vi.hoisted(() => ({ workouts: [], seen: null }));

vi.mock('../../firebase', () => ({ auth: { currentUser: { uid: 'u1' } }, db: {} }));
vi.mock('firebase/firestore', () => ({
  doc: (_db, ...path) => ({ path: path.join('/') }),
  onSnapshot: (_ref, next) => {
    next({ exists: () => mocks.seen !== null, data: () => ({ seen: mocks.seen }) });
    return () => {};
  },
}));
vi.mock('../../context/WorkoutsContext', () => ({ useWorkouts: () => ({ workouts: mocks.workouts, loading: false, error: null }) }));
vi.mock('../../utils/achievementTracker', () => ({
  loadAchievementExtras: vi.fn(async () => ({ weightLogs: [], protections: [], weeklyPlan: null, planVersions: [] })),
  subscribeSeenLevels: (_uid, onData) => {
    onData(mocks.seen !== null ? { seen: mocks.seen, initialized: true } : { seen: {}, initialized: false });
    return () => {};
  },
}));

import AchievementsView from '../AchievementsView';
import { ToastProvider } from '../ui/Toast';
import AchievementCelebration from '../achievements/AchievementCelebration';
import { celebrateAchievements, resetCelebrations } from '../../utils/achievements/celebrations';

const bench = (kg) => ({
  id: 'w1', sessionType: 'strength', date: new Date('2026-09-01T08:00:00Z'), createdAt: new Date('2026-09-01T08:00:00Z'),
  exercises: [{ name: 'Press de banca', sets: [{ weight: kg, reps: 5, setType: 'R' }] }],
});

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-10-21T10:00:00Z'));
  mocks.workouts = [bench(92)];
  mocks.seen = { trono_de_banca: 1 };
  resetCelebrations();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('AchievementsView', () => {
  it('pinta familias, nivel, fecha, «Nuevo» y oculta los secretos', async () => {
    render(<AchievementsView />);
    const card = await screen.findByRole('article', { name: 'Trono de Banca' });
    expect(card.dataset.level).toBe('2');
    expect(card.textContent).toContain('Nivel II · Plata');
    expect(card.textContent).toContain('Nuevo');
    expect(card.textContent).toMatch(/Conseguido el 1 sept 2026/);
    expect(screen.getByRole('heading', { name: 'Fuerza por Ejercicio' })).toBeTruthy();
    expect(screen.queryByRole('article', { name: 'Guardia Nocturna' })).toBeNull();
    expect(screen.getAllByRole('article', { name: 'Logro secreto' })).toHaveLength(3);
    expect(screen.getByText('Conseguidos').parentElement.textContent).toContain('1 / 33');
  });

  it('enseña el árbol con nodos bloqueados y sus recompensas', async () => {
    render(<ToastProvider><AchievementsView /></ToastProvider>);
    fireEvent.click(await screen.findByRole('tab', { name: 'Árbol' }));
    expect(screen.getByRole('listitem', { name: 'Iniciado del Hierro: bloqueado' })).toBeTruthy();
    expect(screen.getByRole('listitem', { name: 'Zenith Prime: bloqueado' }).textContent).toContain('«Zenith Prime»');
  });
});

describe('AchievementCelebration', () => {
  it('muestra la tarjeta del nivel nuevo y la cierra', async () => {
    render(<AchievementCelebration />);
    act(() => celebrateAchievements([{ id: 'trono_de_banca', level: 2, previousLevel: 1 }]));
    const dialog = await screen.findByRole('dialog', { name: 'Logro desbloqueado: Trono de Banca, nivel II' });
    expect(dialog.textContent).toContain('¡Nuevo nivel!');
    fireEvent.click(screen.getByRole('button', { name: 'Genial' }));
    // La salida es animada: con la suite en paralelo puede tardar más del segundo por defecto
    await vi.waitFor(() => expect(screen.queryByRole('dialog')).toBeNull(), { timeout: 5000 });
  }, 10000);
});
