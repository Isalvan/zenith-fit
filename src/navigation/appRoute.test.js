// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ensureRouteHistory, navigateTo, onRouteChange, parseView, resetRouteForTests, viewPath } from './appRoute';

const popped = () => new Promise((resolve) => window.addEventListener('popstate', () => setTimeout(resolve, 0), { once: true }));
const depth = () => window.history.state?.zenithDepth;
const goBack = async () => {
  const done = popped();
  window.history.back();
  await done;
};

describe('rutas de Zenith', () => {
  let stop;
  let seen;

  beforeEach(() => {
    resetRouteForTests();
    window.history.replaceState(null, '', '/');
    seen = [];
    stop = onRouteChange((view) => seen.push(view));
  });
  afterEach(() => stop());

  it('cada pantalla tiene su dirección', () => {
    expect(parseView('/')).toBe('dashboard');
    expect(parseView('/hoy')).toBe('dashboard');
    expect(parseView('/historial/')).toBe('history');
    expect(parseView('/ajustes')).toBe('export');
    expect(parseView('/mcp-authorize')).toBeNull();
    expect(viewPath('weight')).toBe('/peso');
    expect(viewPath('logger')).toBe('/entreno');
  });

  it('atrás desde cualquier pestaña vuelve a Hoy', async () => {
    ensureRouteHistory('dashboard');
    navigateTo('routines');
    navigateTo('stats');
    navigateTo('weight');
    expect(window.location.pathname).toBe('/peso');
    expect(depth()).toBe(1);
    await goBack();
    expect(window.location.pathname).toBe('/');
    expect(seen).toEqual(['dashboard']);
    expect(depth()).toBe(0);
  });

  it('el registro se abre encima de la pantalla y atrás vuelve a ella', async () => {
    ensureRouteHistory('dashboard');
    navigateTo('history');
    navigateTo('logger');
    expect(depth()).toBe(2);
    await goBack();
    expect(window.location.pathname).toBe('/historial');
    expect(seen).toEqual(['history']);
  });

  it('terminar el registro vuelve a Hoy sin dejar pasos encima', async () => {
    ensureRouteHistory('dashboard');
    navigateTo('routines');
    navigateTo('logger');
    const unwind = popped();
    navigateTo('dashboard');
    await unwind;
    expect(window.location.pathname).toBe('/');
    expect(depth()).toBe(0);
    expect(seen).toEqual([]);
  });

  it('un toque mientras se vuelve a Hoy se aplica al llegar', async () => {
    ensureRouteHistory('dashboard');
    navigateTo('history');
    const unwind = popped();
    navigateTo('dashboard');
    navigateTo('routines');
    await unwind;
    expect(window.location.pathname).toBe('/rutinas');
    expect(depth()).toBe(1);
  });

  it('al abrir la app en una pantalla deja Hoy debajo', async () => {
    window.history.replaceState(null, '', '/historial');
    ensureRouteHistory('history');
    expect(depth()).toBe(1);
    await goBack();
    expect(window.location.pathname).toBe('/');
  });

  it('un borrador abierto al cargar es el registro, con Hoy debajo', () => {
    ensureRouteHistory('logger');
    expect(window.location.pathname).toBe('/entreno');
    expect(depth()).toBe(1);
  });

  it('no toca direcciones que no son pantallas', () => {
    window.history.replaceState(null, '', '/mcp-authorize?x=1');
    ensureRouteHistory('dashboard');
    expect(window.location.pathname).toBe('/mcp-authorize');
    expect(depth()).toBeUndefined();
  });
});
