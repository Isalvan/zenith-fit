import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';
import { describe, expect, it, vi } from 'vitest';

const source = await readFile('public/push-sw.js', 'utf8');
function setup() {
  const handlers = {};
  const self = {
    addEventListener: (name, handler) => { handlers[name] = handler; },
    location: { origin: 'https://zenithfit-gym.web.app' },
    registration: { showNotification: vi.fn().mockResolvedValue(undefined) },
    clients: { matchAll: vi.fn().mockResolvedValue([]), openWindow: vi.fn().mockResolvedValue(undefined) }
  };
  runInNewContext(source, { self, URL });
  const invoke = async (name, fields) => {
    let task;
    handlers[name]({ ...fields, waitUntil: promise => { task = promise; } });
    await task;
  };
  return { self, invoke };
}

describe('service worker push importado por Workbox', () => {
  it('la alarma de descanso renotifica y vibra también con ventanas abiertas', async () => {
    const { self, invoke } = setup();
    self.clients.matchAll.mockResolvedValue([{ url: self.location.origin }]);
    await invoke('push', { data: { json: () => ({ title: 'Descanso terminado', body: 'Press', tag: 'zenith-rest' }) } });
    expect(self.registration.showNotification).toHaveBeenCalledWith('Descanso terminado', expect.objectContaining({
      tag: 'zenith-rest', renotify: true, vibrate: [200, 100, 200]
    }));
  });
  it('muestra el payload con los iconos y la URL de navegación', async () => {
    const { self, invoke } = setup();
    await invoke('push', { data: { json: () => ({ title: 'Prueba', body: 'Texto', url: '/', tag: 'zenith-test' }) } });
    expect(self.registration.showNotification).toHaveBeenCalledWith('Prueba', {
      body: 'Texto', icon: '/pwa-192.png', badge: '/pwa-192.png', tag: 'zenith-test', data: { url: '/' }
    });
  });
  it.each([undefined, { json: () => { throw new Error('empty'); } }])('tolera payload vacío o no JSON', async data => {
    const { self, invoke } = setup();
    await invoke('push', { data });
    expect(self.registration.showNotification).toHaveBeenCalledWith('Hora de entrenar', expect.objectContaining({ body: 'Tu sesión programada empieza ahora.' }));
  });
  it('cierra la notificación y enfoca una ventana existente', async () => {
    const { self, invoke } = setup();
    const client = { url: 'https://zenithfit-gym.web.app/', focus: vi.fn(), navigate: vi.fn() };
    self.clients.matchAll.mockResolvedValue([client]);
    const notification = { data: { url: '/' }, close: vi.fn() };
    await invoke('notificationclick', { notification });
    expect(notification.close).toHaveBeenCalled();
    expect(client.focus).toHaveBeenCalled();
    expect(client.navigate).toHaveBeenCalledWith('https://zenithfit-gym.web.app/');
    expect(self.clients.openWindow).not.toHaveBeenCalled();
  });
  it('abre la app cuando no hay ventana y rechaza URLs externas', async () => {
    const { self, invoke } = setup();
    await invoke('notificationclick', { notification: { close: vi.fn() } });
    expect(self.clients.openWindow).toHaveBeenCalledWith('https://zenithfit-gym.web.app/');
    self.clients.openWindow.mockClear();
    await invoke('notificationclick', { notification: { close: vi.fn(), data: { url: 'https://other.test' } } });
    expect(self.clients.openWindow).not.toHaveBeenCalled();
  });
});
