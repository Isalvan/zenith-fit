// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  createPinRecord, verifyPin, enableLock, disableLock, isLockEnabled, readLockConfig,
  registerFailure, getRemainingWaitMs, waitAfterFailure, clearFailures,
  shouldLockAfterBackground, isValidPin, registerBiometric, authenticateBiometric, isBiometricAvailable
} from './appLock';

describe('appLock', () => {
  beforeEach(() => { localStorage.clear(); vi.restoreAllMocks(); });

  it('valida PIN de 4 a 8 dígitos', () => {
    expect(isValidPin('1234')).toBe(true);
    expect(isValidPin('12345678')).toBe(true);
    expect(isValidPin('123')).toBe(false);
    expect(isValidPin('123456789')).toBe(false);
    expect(isValidPin('12a4')).toBe(false);
  });

  it('hashea con sal aleatoria y verifica el PIN', async () => {
    const a = await createPinRecord('1234');
    const b = await createPinRecord('1234');
    expect(a.pinSalt).not.toBe(b.pinSalt);
    expect(a.pinHash).not.toBe(b.pinHash);
    expect(a.pinHash).not.toContain('1234');
    expect(await verifyPin('1234', a)).toBe(true);
    expect(await verifyPin('4321', a)).toBe(false);
  });

  it('espera progresiva desde el 5.º fallo y se duplica', () => {
    expect(waitAfterFailure(4)).toBe(0);
    expect(waitAfterFailure(5)).toBe(30000);
    expect(waitAfterFailure(6)).toBe(60000);
    expect(waitAfterFailure(7)).toBe(120000);
    const now = 1000;
    for (let i = 0; i < 4; i++) registerFailure(now);
    expect(getRemainingWaitMs(now)).toBe(0);
    registerFailure(now);
    expect(getRemainingWaitMs(now)).toBe(30000);
    expect(getRemainingWaitMs(now + 31000)).toBe(0);
    registerFailure(now + 31000);
    expect(getRemainingWaitMs(now + 31000)).toBe(60000);
    clearFailures();
    expect(getRemainingWaitMs(now)).toBe(0);
  });

  it('bloquea tras más de 5 minutos en segundo plano', () => {
    expect(shouldLockAfterBackground(0, 5 * 60 * 1000)).toBe(false);
    expect(shouldLockAfterBackground(0, 5 * 60 * 1000 + 1)).toBe(true);
    expect(shouldLockAfterBackground(null, 10 ** 9)).toBe(false);
  });

  it('activa y solo desactiva con el PIN correcto', async () => {
    await enableLock({ pin: '1234', credentialId: 'abc' });
    expect(isLockEnabled()).toBe(true);
    expect(readLockConfig().credentialId).toBe('abc');
    expect(await disableLock({})).toBe(false);
    expect(await disableLock({ pin: '0000' })).toBe(false);
    expect(isLockEnabled()).toBe(true);
    expect(await disableLock({ pin: '1234' })).toBe(true);
    expect(isLockEnabled()).toBe(false);
  });

  it('WebAuthn simulado: registro, autenticación y disponibilidad', async () => {
    const create = vi.fn().mockResolvedValue({ rawId: new Uint8Array([1, 2, 3]).buffer });
    const get = vi.fn().mockResolvedValue({});
    Object.defineProperty(navigator, 'credentials', { value: { create, get }, configurable: true });
    window.PublicKeyCredential = { isUserVerifyingPlatformAuthenticatorAvailable: vi.fn().mockResolvedValue(true) };

    expect(await isBiometricAvailable()).toBe(true);
    const id = await registerBiometric();
    expect(id).toBe('AQID');
    expect(create.mock.calls[0][0].publicKey.authenticatorSelection).toEqual({
      authenticatorAttachment: 'platform', userVerification: 'required'
    });
    expect(await authenticateBiometric(id)).toBe(true);
    expect(get.mock.calls[0][0].publicKey.userVerification).toBe('required');
    get.mockRejectedValue(new Error('cancelado'));
    expect(await authenticateBiometric(id)).toBe(false);
    expect(await authenticateBiometric(null)).toBe(false);
  });
});
