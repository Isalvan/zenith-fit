// @vitest-environment jsdom
import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ toast: vi.fn(), transaction: vi.fn(), data: null, writes: [], deletes: [] }));
vi.mock('../../firebase', () => ({ db: {}, auth: { currentUser: { uid: 'u1' } } }));
vi.mock('firebase/firestore', async importOriginal => ({
  ...await importOriginal(),
  doc: vi.fn((...args) => args.filter(a => typeof a === 'string').join('/')),
  collection: vi.fn(), query: vi.fn(), where: vi.fn(),
  runTransaction: mocks.transaction, serverTimestamp: () => 'server-time',
  getDocs: vi.fn(async () => ({ empty: true })),
  onSnapshot: vi.fn((ref, callback) => {
    callback({ ref, exists: () => Boolean(ref && mocks.data), data: () => mocks.data, docs: [] });
    return vi.fn();
  })
}));
vi.mock('../ui/Toast', () => ({ useToast: () => mocks.toast }));
vi.mock('../ui/ConfirmDialog', () => ({ useConfirm: () => vi.fn(async () => true) }));
import { WeeklyPlanner } from '../RoutinesView';
import { setDataSource } from '../../data/source';
import { refreshApiSession } from '../../data/api/session';

const plan = { weeksCount: 1, startDate: '2026-01-01', manualActiveWeek: null, weeks: { 0: { 1: 'r1' } } };
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-10-21T12:00:00Z'));
  mocks.data = plan;
  mocks.writes = [];
  mocks.deletes = [];
  mocks.transaction.mockImplementation(async (db, callback) => callback({
    get: async ref => ({ exists: () => !ref.includes('versions'), data: () => mocks.data }),
    set: (ref, data) => mocks.writes.push({ ref, data }),
    delete: ref => mocks.deletes.push(ref),
  }));
});
afterEach(() => {
  cleanup();
  setDataSource('firestore');
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  vi.useRealTimers();
});

describe('plan semanal: guardado versionado', () => {
  it('si falla el guardado revierte el estado local y avisa', async () => {
    mocks.transaction.mockRejectedValue(new Error('denegado'));
    vi.spyOn(console, 'error').mockImplementation(() => {});
    render(<WeeklyPlanner routines={[]} />);
    fireEvent.click(screen.getByRole('button', { name: /2 Semanas/ }));
    await waitFor(() => expect(mocks.toast).toHaveBeenCalledWith('Error al guardar planificación', 'error'));
    expect(mocks.toast).not.toHaveBeenCalledWith(expect.stringContaining('Plan cambiado'), 'success');
    expect(screen.queryByText('Semana 2')).toBeNull();
  });
  it('guarda plan y versión juntos cuando no cambia el número de días', async () => {
    render(<WeeklyPlanner routines={[]} />);
    fireEvent.click(screen.getByRole('button', { name: /2 Semanas/ }));
    await waitFor(() => expect(mocks.toast).toHaveBeenCalledWith('Plan cambiado a 2 semana(s)', 'success'));
    expect(mocks.writes.some(w => w.ref.endsWith('versions/2026-10-19'))).toBe(true);
  });
  it('añadir un día mantiene el vigente y escribe la versión del lunes siguiente', async () => {
    render(<WeeklyPlanner routines={[{ id: 'r1', name: 'Rutina' }]} />);
    fireEvent.click(screen.getByText('Miércoles').parentElement.querySelector('button'));
    fireEvent.click(within(screen.getByText('Miércoles').parentElement).getByRole('button', { name: 'Rutina' }));
    await waitFor(() => expect(mocks.writes.some(w => w.ref === 'weekly_plans/u1')).toBe(true));
    const stored = mocks.writes.find(w => w.ref === 'weekly_plans/u1').data;
    expect(stored.weeks).toEqual(plan.weeks);
    expect(stored.pendingPlan).toMatchObject({ effectiveFrom: '2026-10-26', plan: { weeks: { 0: { 3: 'r1' } } } });
    expect(mocks.writes.find(w => w.ref.endsWith('versions/2026-10-26')).data.weeks[0][3]).toBe('r1');
  });
  it('muestra los pendientes y descarta el plan pendiente y su versión en una transacción', async () => {
    mocks.data = { ...plan, pendingPlan: { plan: { ...plan, weeks: { 0: { 1: 'r1', 3: 'r1' } } }, effectiveFrom: '2026-10-26' } };
    render(<WeeklyPlanner routines={[]} />);
    expect(screen.getByRole('status').textContent).toContain('Cambios desde el lunes 26/10');
    fireEvent.click(screen.getByRole('button', { name: 'Descartar cambios' }));
    await waitFor(() => expect(mocks.deletes).toContain('weekly_plans/u1/versions/2026-10-26'));
    expect(mocks.writes.at(-1).data).not.toHaveProperty('pendingPlan');
    expect(mocks.writes.at(-1).data.weeks).toEqual(plan.weeks);
  });
  it('activa pendientes vencidos al cargar sin borrar la versión histórica', async () => {
    mocks.data = { ...plan, pendingPlan: { plan, effectiveFrom: '2026-10-19' } };
    render(<WeeklyPlanner routines={[]} />);
    await waitFor(() => expect(mocks.writes).toHaveLength(1));
    expect(mocks.writes[0].data).not.toHaveProperty('pendingPlan');
    expect(mocks.deletes).toEqual([]);
    expect(screen.queryByRole('status')).toBeNull();
  });
  it('permite marcar la descarga sin contar el booleano como sesión', async () => {
    render(<WeeklyPlanner routines={[]} />);
    fireEvent.click(screen.getByRole('switch', { name: 'Semana de descarga' }));
    await waitFor(() => expect(mocks.writes.some(w => w.data.weeks?.[0]?.deload === true)).toBe(true));
    expect(mocks.writes.find(w => w.ref === 'weekly_plans/u1').data).not.toHaveProperty('pendingPlan');
  });

  it('serializa las ediciones API sobre el último plan pendiente confirmado', async () => {
    const routine = '01920001-0000-7000-8000-000000000000';
    const other = '01920002-0000-7000-8000-000000000000';
    let remote = { weeks_count: 1, start_date: '2026-01-01', weeks: [{ 1: routine }], updated_at: '2026-10-19T10:00:00Z' };
    const writes = [];
    let releaseFirst;
    const firstWrite = new Promise((resolve) => { releaseFirst = resolve; });
    const response = (data) => ({ status: 200, ok: true, text: async () => JSON.stringify(data) });
    vi.stubGlobal('fetch', vi.fn(async (url, init) => {
      const { pathname } = new URL(url, window.location.origin);
      if (pathname.endsWith('/auth/me')) return response({ user: { id: 'api-u1' } });
      if (pathname.endsWith('/csrf-cookie')) return { status: 204, ok: true };
      if (pathname.endsWith('/plan-templates')) return response({ data: [] });
      if (pathname.endsWith('/plan')) {
        if (init.method === 'PUT') {
          const body = JSON.parse(init.body);
          writes.push(body);
          if (writes.length === 1) {
            await firstWrite;
            remote = { ...remote, pending: { ...body, weeks: [{ ...body.weeks[0], 2: other }] } };
          } else {
            remote = { ...remote, pending: body };
          }
        }
        return response({ data: remote });
      }
      throw new Error(`Petición inesperada: ${pathname}`);
    }));
    setDataSource('api');
    await refreshApiSession();
    render(<WeeklyPlanner routines={[{ id: routine, name: 'Rutina' }, { id: other, name: 'Otra' }]} />);

    await within(screen.getByText('Lunes').parentElement).findByRole('button', { name: /Rutina/ });
    const assign = (day) => {
      const row = screen.getByText(day).parentElement;
      fireEvent.click(row.querySelector('button'));
      fireEvent.click(within(row).getByRole('button', { name: 'Rutina' }));
    };
    assign('Miércoles');
    await waitFor(() => expect(writes).toHaveLength(1));
    try {
      assign('Viernes');
      await act(async () => {});
      expect(writes).toHaveLength(1);
    } finally {
      releaseFirst();
    }

    await waitFor(() => expect(writes).toHaveLength(2));
    expect(writes[1]).toMatchObject({
      effective_from: '2026-10-26',
      weeks: [{ 1: routine, 2: other, 3: routine, 5: routine }],
    });
    await within(screen.getByText('Viernes').parentElement).findByRole('button', { name: /Rutina/ });
  });
});
