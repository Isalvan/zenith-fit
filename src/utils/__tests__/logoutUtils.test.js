// @vitest-environment jsdom
import { describe, expect, it, vi, beforeEach } from 'vitest';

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

describe('logoutUtils', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    sessionStorage.clear();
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

  it('5. la propia pestaña no se recarga con su aviso y cierra la sesión antes de avisar', async () => {
    const callback = vi.fn();
    const order = [];
    vi.mocked(signOut).mockImplementationOnce(async () => { order.push('signOut'); });
    const unsubscribe = setupLogoutListener(callback);
    const other = new BroadcastChannel('zenith_auth_channel');
    other.onmessage = () => order.push('broadcast');

    await logoutAndClearData({ forceWipe: false });
    await new Promise(resolve => setTimeout(resolve, 10));

    expect(callback).not.toHaveBeenCalled();
    expect(order).toEqual(['signOut', 'broadcast']);
    other.close();
    unsubscribe();
  });
});
