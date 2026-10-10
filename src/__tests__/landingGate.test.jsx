// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, act } from '@testing-library/react';

vi.mock('../firebase', () => ({ auth: {}, db: {} }));
vi.mock('firebase/auth', () => ({ signOut: vi.fn() }));
vi.mock('../hooks/useAuth', () => ({ useAuth: () => ({ user: null, loading: false }) }));
vi.mock('../hooks/useNotifications', () => ({ useNotifications: () => {} }));
vi.mock('../components/Dashboard', () => ({ default: () => null }));
vi.mock('../components/Landing', () => ({ default: () => <div data-testid="landing">landing</div> }));
vi.mock('../components/Auth', () => ({
  default: ({ onBack }) => (
    <div data-testid="auth">
      {onBack && <button onClick={onBack}>volver</button>}
    </div>
  ),
}));

import App from '../App';

const goToHash = (hash) => act(() => {
  window.location.hash = hash;
  window.dispatchEvent(new HashChangeEvent('hashchange'));
});

describe('portada sin sesión', () => {
  beforeEach(() => {
    window.history.replaceState(null, '', '/');
    localStorage.clear();
  });
  afterEach(cleanup);

  it('enseña la landing a quien llega sin sesión', async () => {
    render(<App />);
    expect(await screen.findByTestId('landing')).toBeTruthy();
    expect(screen.queryByTestId('auth')).toBeNull();
  });

  it('abre el acceso con #entrar y vuelve a la landing', async () => {
    render(<App />);
    await screen.findByTestId('landing');

    goToHash('#entrar');
    expect(screen.getByTestId('auth')).toBeTruthy();
    expect(screen.queryByTestId('landing')).toBeNull();

    fireEvent.click(screen.getByText('volver'));
    expect(await screen.findByTestId('landing')).toBeTruthy();
    expect(window.location.hash).toBe('');
  });

  it('no cambia de pantalla con los enlaces internos de la landing', async () => {
    render(<App />);
    await screen.findByTestId('landing');
    goToHash('#consecuencias');
    expect(screen.getByTestId('landing')).toBeTruthy();
  });

  it('va directo al acceso en el consentimiento del MCP, sin botón de volver', () => {
    window.history.replaceState(null, '', '/mcp-authorize?request=zfr_0123');
    render(<App />);
    expect(screen.getByTestId('auth')).toBeTruthy();
    expect(screen.queryByText('volver')).toBeNull();
    expect(screen.queryByTestId('landing')).toBeNull();
  });

  it('va directo al acceso en la app instalada', () => {
    window.matchMedia = vi.fn((query) => ({ matches: query === '(display-mode: standalone)' }));
    render(<App />);
    expect(screen.getByTestId('auth')).toBeTruthy();
    delete window.matchMedia;
  });
});
