// @vitest-environment jsdom
import React, { useEffect } from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, within } from '@testing-library/react';

// vi.mock se eleva al principio del archivo: los dobles tienen que crearse elevados también
const { mounts, stubView } = vi.hoisted(() => {
  const mounts = {};
  const stubView = (name) => {
    const View = (props) => {
      useEffect(() => {
        mounts[name] = (mounts[name] || 0) + 1;
      }, []);
      return (
        <div data-testid={`view-${name}`} data-active={String(props.isActive)}>
          {name}
          {props.onBack && <button onClick={props.onBack}>volver-{name}</button>}
          {props.onNavigate && name === 'dashboard' && <button onClick={() => props.onNavigate()}>empezar</button>}
        </div>
      );
    };
    return { default: View };
  };
  return { mounts, stubView };
});

vi.mock('../firebase', () => ({ auth: {}, db: {} }));
vi.mock('firebase/auth', () => ({ signOut: vi.fn() }));
vi.mock('../hooks/useAuth', () => ({ useAuth: () => ({ user: { uid: 'u1' }, loading: false }) }));
vi.mock('../hooks/useNotifications', () => ({ useNotifications: () => {} }));
vi.mock('../components/ui/OfflineBanner', () => ({ OfflineBanner: () => null }));
vi.mock('../components/Auth', () => ({ default: () => null }));
vi.mock('../components/Dashboard', () => stubView('dashboard'));
vi.mock('../components/WorkoutLogger', () => stubView('logger'));
vi.mock('../components/StatsView', () => stubView('stats'));
vi.mock('../components/HistoryView', () => stubView('history'));
vi.mock('../components/ExportView', () => stubView('export'));
vi.mock('../components/RoutinesView', () => stubView('routines'));
vi.mock('../components/ProfileView', () => stubView('profile'));
vi.mock('../components/WeightView', () => stubView('weight'));
vi.mock('../components/AchievementsView', () => stubView('achievements'));
vi.mock('../components/CardioLogger', () => stubView('cardio'));

import App from '../App';

const bottomBar = () => within(screen.getByRole('navigation', { name: 'Secciones' }));
const wrapperOf = (name) => screen.getByTestId(`view-${name}`).parentElement;

describe('navegación entre pantallas', () => {
  beforeEach(() => {
    Object.keys(mounts).forEach((k) => delete mounts[k]);
    localStorage.clear();
    window.scrollTo = vi.fn();
  });
  afterEach(cleanup);

  it('mantiene montadas las pantallas visitadas y solo muestra la activa', async () => {
    render(<App />);
    expect(wrapperOf('dashboard').hidden).toBe(false);

    fireEvent.click(bottomBar().getByText('Historial'));
    await screen.findByTestId('view-history');
    expect(wrapperOf('history').hidden).toBe(false);
    expect(wrapperOf('dashboard').hidden).toBe(true);

    fireEvent.click(bottomBar().getByText('Hoy'));
    fireEvent.click(bottomBar().getByText('Historial'));
    expect(wrapperOf('history').hidden).toBe(false);
    expect(mounts.history).toBe(1);
    expect(mounts.dashboard).toBe(1);
  });

  it('avisa al inicio de cuándo vuelve a estar visible', async () => {
    render(<App />);
    expect(screen.getByTestId('view-dashboard').dataset.active).toBe('true');
    fireEvent.click(bottomBar().getByText('Rutinas'));
    await screen.findByTestId('view-routines');
    expect(screen.getByTestId('view-dashboard').dataset.active).toBe('false');
  });

  it('abre el entreno sin barra inferior y vuelve al inicio al salir', async () => {
    render(<App />);
    fireEvent.click(screen.getByText('empezar'));
    await screen.findByTestId('view-logger');
    expect(screen.queryByRole('navigation', { name: 'Secciones' })).toBeNull();
    expect(wrapperOf('dashboard').hidden).toBe(true);

    fireEvent.click(screen.getByText('volver-logger'));
    expect(screen.queryByTestId('view-logger')).toBeNull();
    expect(wrapperOf('dashboard').hidden).toBe(false);
    expect(mounts.dashboard).toBe(1);
  });
});
