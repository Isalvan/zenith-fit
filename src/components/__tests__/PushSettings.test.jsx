// @vitest-environment jsdom
import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ toast: vi.fn(), getIdToken: vi.fn() }));
vi.mock('../../firebase', () => ({ db: {}, auth: { currentUser: { uid: 'u1', getIdToken: mocks.getIdToken } } }));
vi.mock('firebase/firestore', () => ({
  collection: vi.fn(), query: vi.fn(), where: vi.fn(), getDocs: vi.fn().mockResolvedValue({ docs: [] }),
  doc: vi.fn((db, collection, uid) => `${collection}/${uid}`), setDoc: vi.fn(), updateDoc: vi.fn(), serverTimestamp: () => 'SERVER_TIME'
}));
vi.mock('../ui/Toast', () => ({ useToast: () => mocks.toast }));
vi.mock('../ui/ConfirmDialog', () => ({ useConfirm: () => vi.fn() }));
vi.mock('../../utils/pushConfig', () => ({ PUSH_API_URL: 'https://push-api.example' }));
vi.mock('../../utils/pushSubscription', () => ({
  getTimeZone: () => 'Europe/Madrid', isPushSupported: vi.fn(() => true),
  subscribeToPush: vi.fn().mockResolvedValue({}), unsubscribeFromPush: vi.fn().mockResolvedValue(undefined)
}));

import { setDoc } from 'firebase/firestore';
import { isPushSupported, subscribeToPush, unsubscribeFromPush } from '../../utils/pushSubscription';
import UserProfileSettings from '../settings/UserProfileSettings';

const mount = (notificationEnabled = false, restPushEnabled = false) => {
  const setNotificationEnabled = vi.fn();
  render(<UserProfileSettings notificationEnabled={notificationEnabled} setNotificationEnabled={setNotificationEnabled}
    restPushEnabled={restPushEnabled} setRestPushEnabled={vi.fn()}
    notificationTime="18:00" notificationDays={[1, 3, 5]} setNotificationDays={vi.fn()} setNotificationTime={vi.fn()}
    onSave={vi.fn()} isSaving={false} />);
  return setNotificationEnabled;
};

beforeEach(() => {
  vi.clearAllMocks();
  isPushSupported.mockReturnValue(true);
  vi.stubGlobal('Notification', { requestPermission: vi.fn().mockResolvedValue('granted') });
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ sent: 1, failed: 0, removed: 0 }))));
  mocks.getIdToken.mockResolvedValue('id-token');
  setDoc.mockResolvedValue();
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('ajustes de Web Push', () => {
  it('pide permiso, suscribe y guarda ajustes y zona antes de activar el interruptor', async () => {
    const update = mount();
    fireEvent.click(screen.getByRole('switch', { name: 'Activar notificaciones' }));
    await waitFor(() => expect(update).toHaveBeenCalledWith(true));
    expect(Notification.requestPermission).toHaveBeenCalledTimes(1);
    expect(subscribeToPush).toHaveBeenCalledWith('u1');
    expect(setDoc).toHaveBeenCalledWith('user_settings/u1', {
      notificationEnabled: true, notificationTime: '18:00', notificationDays: [1, 3, 5],
      timeZone: 'Europe/Madrid', updatedAt: 'SERVER_TIME'
    }, { merge: true });
    expect(subscribeToPush.mock.invocationCallOrder[0]).toBeLessThan(setDoc.mock.invocationCallOrder[0]);
    expect(setDoc.mock.invocationCallOrder[0]).toBeLessThan(update.mock.invocationCallOrder[0]);
  });
  it('muestra la ayuda para iPhone cuando falta soporte', async () => {
    isPushSupported.mockReturnValue(false);
    const update = mount();
    fireEvent.click(screen.getByRole('switch', { name: 'Activar notificaciones' }));
    await waitFor(() => expect(mocks.toast).toHaveBeenCalledWith('Este navegador no admite notificaciones. En iPhone, añade Zenith a la pantalla de inicio.', 'warning'));
    expect(subscribeToPush).not.toHaveBeenCalled();
    expect(update).not.toHaveBeenCalled();
  });
  it('no activa ni guarda si el permiso es denegado', async () => {
    Notification.requestPermission.mockResolvedValue('denied');
    const update = mount();
    fireEvent.click(screen.getByRole('switch', { name: 'Activar notificaciones' }));
    await waitFor(() => expect(mocks.toast).toHaveBeenCalledWith('Se requiere permiso para las notificaciones.', 'warning'));
    expect(update).not.toHaveBeenCalled();
    expect(setDoc).not.toHaveBeenCalled();
  });
  it('desuscribe y persiste la desactivación', async () => {
    const update = mount(true);
    fireEvent.click(screen.getByRole('switch', { name: 'Activar notificaciones' }));
    await waitFor(() => expect(update).toHaveBeenCalledWith(false));
    expect(unsubscribeFromPush).toHaveBeenCalledWith('u1');
    expect(setDoc).toHaveBeenCalledWith('user_settings/u1', expect.objectContaining({ notificationEnabled: false }), { merge: true });
  });
  it('el botón visible con notificaciones activas envía el ID token y comunica los contadores', async () => {
    mount(true);
    fireEvent.click(screen.getByRole('button', { name: 'Enviar prueba' }));
    await waitFor(() => expect(fetch).toHaveBeenCalledWith('https://push-api.example/push/test', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ idToken: 'id-token' })
    }));
    await waitFor(() => expect(mocks.toast).toHaveBeenCalledWith(expect.stringContaining('1 enviadas, 0 fallidas'), 'success'));
  });
  it('oculta la prueba cuando las notificaciones están desactivadas', () => {
    mount();
    expect(screen.queryByRole('button', { name: 'Enviar prueba' })).toBeNull();
  });
  it('activa descanso por separado y pide permiso antes de suscribir', async () => {
    mount();
    fireEvent.click(screen.getByRole('switch', { name: 'Avisar al terminar el descanso' }));
    await waitFor(() => expect(setDoc).toHaveBeenCalledWith('user_settings/u1', {
      restPushEnabled: true, timeZone: 'Europe/Madrid', updatedAt: 'SERVER_TIME'
    }, { merge: true }));
    expect(Notification.requestPermission).toHaveBeenCalled();
    expect(subscribeToPush).toHaveBeenCalledWith('u1');
  });
  it('mantiene suscripción al apagar diario si descanso sigue activo', async () => {
    const update = mount(true, true);
    fireEvent.click(screen.getByRole('switch', { name: 'Activar notificaciones' }));
    await waitFor(() => expect(update).toHaveBeenCalledWith(false));
    expect(unsubscribeFromPush).not.toHaveBeenCalled();
  });
  it.each([false, true])('al apagar descanso con diario=%s solo desuscribe si ambos quedan apagados', async daily => {
    mount(daily, true);
    fireEvent.click(screen.getByRole('switch', { name: 'Avisar al terminar el descanso' }));
    await waitFor(() => expect(setDoc).toHaveBeenCalledWith('user_settings/u1', expect.objectContaining({ restPushEnabled: false }), { merge: true }));
    expect(unsubscribeFromPush).toHaveBeenCalledTimes(daily ? 0 : 1);
    expect(fetch).toHaveBeenCalledWith('https://push-api.example/push/rest/cancel', expect.objectContaining({ keepalive: true }));
  });
  it('muestra prueba cuando solo descanso está activo', () => {
    mount(false, true);
    expect(screen.getByRole('button', { name: 'Enviar prueba' })).toBeTruthy();
  });
});
