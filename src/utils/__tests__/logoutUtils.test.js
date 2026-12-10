// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi, beforeEach } from 'vitest';

class MockBroadcastChannel {
  static instances = [];
  constructor(name) {
    this.name = name;
    this.listeners = [];
    MockBroadcastChannel.instances.push(this);
  }
  addEventListener(type, cb) {
    if (type === 'message') this.listeners.push(cb);
  }
  removeEventListener(type, cb) {
    if (type === 'message') {
      this.listeners = this.listeners.filter(l => l !== cb);
    }
  }
  postMessage(data) {
    MockBroadcastChannel.instances.forEach(inst => {
      if (inst !== this && inst.name === this.name) {
        if (inst.onmessage) inst.onmessage({ data });
        inst.listeners.forEach(cb => cb({ data }));
      }
    });
  }
  close() {
    const idx = MockBroadcastChannel.instances.indexOf(this);
    if (idx !== -1) MockBroadcastChannel.instances.splice(idx, 1);
  }
}

globalThis.BroadcastChannel = MockBroadcastChannel;

vi.mock('../../firebase', () => ({
  auth: {},
  db: {}
}));

vi.mock('firebase/auth', () => ({
  signOut: vi.fn(() => Promise.resolve())
}));

vi.mock('firebase/firestore', () => ({
  terminate: vi.fn(() => Promise.resolve()),
  clearIndexedDbPersistence: vi.fn(() => Promise.resolve())
}));

import { signOut } from 'firebase/auth';
import { terminate, clearIndexedDbPersistence } from 'firebase/firestore';
import { logoutAndClearData, setupLogoutListener } from '../logoutUtils';
import { getApiUser, refreshApiSession } from '../../data/api/session';
import { resetDataSourceCache, setDataSource } from '../../data/source';

describe('logoutUtils', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    sessionStorage.clear();
  });

  afterEach(() => {
    localStorage.clear();
    resetDataSourceCache();
    vi.unstubAllGlobals();
  });

  it('1. standard logout clears storage and signs out without terminating DB', async () => {
    localStorage.setItem('zenith_workout_draft', JSON.stringify({ exercises: [1] }));
    sessionStorage.setItem('zenith_shared_device', 'true');

    const result = await logoutAndClearData({ forceWipe: false });

    expect(result.success).toBe(true);
    expect(signOut).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem('zenith_workout_draft')).toBeNull();
    expect(sessionStorage.getItem('zenith_shared_device')).toBeNull();
    expect(terminate).not.toHaveBeenCalled();
    expect(clearIndexedDbPersistence).not.toHaveBeenCalled();
  });

  it('2. forceWipe logout terminates firestore and clears indexedDB persistence', async () => {
    const result = await logoutAndClearData({ forceWipe: true });

    expect(result.success).toBe(true);
    expect(result.indexedDbCleared).toBe(true);
    expect(result.warningMessage).toBeNull();
    expect(terminate).toHaveBeenCalledTimes(1);
    expect(clearIndexedDbPersistence).toHaveBeenCalledTimes(1);
  });

  it('3. forceWipe handles failed-precondition error when multiple tabs are open', async () => {
    const err = new Error('Multiple tabs open');
    err.code = 'failed-precondition';
    vi.mocked(clearIndexedDbPersistence).mockRejectedValueOnce(err);

    const result = await logoutAndClearData({ forceWipe: true });

    expect(result.success).toBe(true);
    expect(result.indexedDbCleared).toBe(false);
    expect(result.warningMessage).toContain('múltiples pestañas');
  });

  it('4. setupLogoutListener receives broadcast messages and triggers callback', async () => {
    const callback = vi.fn();

    const unsubscribe = setupLogoutListener(callback);

    const channel = new BroadcastChannel('zenith_auth_channel');
    channel.postMessage({ type: 'LOGOUT_AND_CLEAR', forceWipe: true });

    // Allow microtasks queue to process async handleMessage
    await new Promise(resolve => setTimeout(resolve, 10));

    expect(callback).toHaveBeenCalledWith({ type: 'LOGOUT_AND_CLEAR', forceWipe: true });

    unsubscribe();
  });

  it('conserva la sesión y los datos si falla la red y permite reintentar el cierre API', async () => {
    setDataSource('api');
    let logoutStatus;
    vi.stubGlobal('fetch', vi.fn(async (url) => {
      if (url.endsWith('/auth/me')) return Response.json({ user: { id: 'api-user' } });
      if (url.endsWith('/sanctum/csrf-cookie')) return new Response(null, { status: 204 });
      if (url.endsWith('/auth/logout') && logoutStatus) return new Response(null, { status: logoutStatus });
      throw new TypeError('Network error');
    }));
    await refreshApiSession();
    localStorage.setItem('zenith_workout_draft', 'borrador');
    sessionStorage.setItem('zenith_shared_device', 'true');
    const callback = vi.fn();
    const unsubscribe = setupLogoutListener(callback);

    try {
      await expect(logoutAndClearData({ forceWipe: true })).resolves.toMatchObject({
        success: false,
        errorMessage: expect.stringContaining('inténtalo de nuevo'),
      });
      expect(getApiUser()?.uid).toBe('api-user');
      expect(localStorage.getItem('zenith_workout_draft')).toBe('borrador');
      expect(sessionStorage.getItem('zenith_shared_device')).toBe('true');
      expect(clearIndexedDbPersistence).not.toHaveBeenCalled();
      expect(callback).not.toHaveBeenCalled();

      logoutStatus = 401;
      await expect(logoutAndClearData({ forceWipe: true })).resolves.toMatchObject({ success: true });
      expect(getApiUser()).toBeNull();
      expect(localStorage.getItem('zenith_workout_draft')).toBeNull();
      expect(sessionStorage.getItem('zenith_shared_device')).toBeNull();
      expect(clearIndexedDbPersistence).toHaveBeenCalledTimes(1);
      expect(callback).toHaveBeenCalled();
    } finally {
      unsubscribe();
    }
  });
});
