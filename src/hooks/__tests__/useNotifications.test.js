// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../firebase', () => ({ db: {} }));
vi.mock('firebase/firestore', () => ({ doc: vi.fn((db, collection, id) => `${collection}/${id}`), getDoc: vi.fn(), setDoc: vi.fn() }));
vi.mock('../../utils/pushSubscription', () => ({ getTimeZone: vi.fn(() => 'Europe/Madrid'), isPushSupported: vi.fn(() => true), subscribeToPush: vi.fn().mockResolvedValue({}) }));

import { getDoc, setDoc } from 'firebase/firestore';
import { isPushSupported, subscribeToPush } from '../../utils/pushSubscription';
import { useNotifications } from '../useNotifications';

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal('Notification', { permission: 'granted' });
  isPushSupported.mockReturnValue(true);
  getDoc.mockResolvedValue({ exists: () => true, data: () => ({ notificationEnabled: true, timeZone: 'UTC' }) });
});

describe('sincronización push al cargar la sesión', () => {
  it('sincroniza cuando solo están activas las alarmas de descanso', async () => {
    getDoc.mockResolvedValue({ exists: () => true, data: () => ({ restPushEnabled: true, notificationEnabled: false }) });
    const { unmount } = renderHook(() => useNotifications({ uid: 'u1' }));
    await waitFor(() => expect(subscribeToPush).toHaveBeenCalledTimes(1));
    unmount();
  });
  it('espera al usuario y sincroniza una vez por uid, guardando una zona distinta', async () => {
    const { rerender, unmount } = renderHook(({ user }) => useNotifications(user), { initialProps: { user: null } });
    expect(getDoc).not.toHaveBeenCalled();
    rerender({ user: { uid: 'u1' } });
    await waitFor(() => expect(setDoc).toHaveBeenCalledExactlyOnceWith('user_settings/u1', { timeZone: 'Europe/Madrid' }, { merge: true }));
    rerender({ user: { uid: 'u1' } });
    expect(subscribeToPush).toHaveBeenCalledTimes(1);
    unmount();
  });
  it('no escribe si la zona horaria coincide', async () => {
    getDoc.mockResolvedValue({ exists: () => true, data: () => ({ notificationEnabled: true, timeZone: 'Europe/Madrid' }) });
    const { unmount } = renderHook(() => useNotifications({ uid: 'u1' }));
    await waitFor(() => expect(subscribeToPush).toHaveBeenCalledTimes(1));
    expect(setDoc).not.toHaveBeenCalled();
    unmount();
  });
  it('no suscribe con notificaciones desactivadas o sin permiso', async () => {
    getDoc.mockResolvedValue({ exists: () => true, data: () => ({ notificationEnabled: false }) });
    const { unmount } = renderHook(() => useNotifications({ uid: 'u1' }));
    await act(async () => {});
    expect(subscribeToPush).not.toHaveBeenCalled();
    unmount();
    vi.stubGlobal('Notification', { permission: 'denied' });
    const second = renderHook(() => useNotifications({ uid: 'u2' }));
    expect(getDoc).toHaveBeenCalledTimes(1);
    second.unmount();
  });
  it('cancela una lectura pendiente cuando cambia la sesión', async () => {
    let resolve;
    getDoc.mockReturnValue(new Promise(done => { resolve = done; }));
    const { unmount } = renderHook(() => useNotifications({ uid: 'u1' }));
    unmount();
    await act(async () => { resolve({ exists: () => true, data: () => ({ notificationEnabled: true }) }); });
    expect(subscribeToPush).not.toHaveBeenCalled();
  });
});
