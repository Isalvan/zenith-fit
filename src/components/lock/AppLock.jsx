import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Lock, Fingerprint } from 'lucide-react';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';
import {
  isLockEnabled,
  readLockConfig,
  verifyPin,
  registerFailure,
  clearFailures,
  getRemainingWaitMs,
  shouldLockAfterBackground,
  authenticateBiometric,
  isValidPin,
  DEFAULT_LOCK_AFTER_MS
} from '../../utils/appLock';

// Capa superior que tapa la app mientras está bloqueada. Solo se monta con sesión iniciada.
const AppLock = ({ onForgotPin, isLoggingOut, logoutError }) => {
  const [locked, setLocked] = useState(isLockEnabled);
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [waitMs, setWaitMs] = useState(() => getRemainingWaitMs());
  const [busy, setBusy] = useState(false);
  const hiddenAtRef = useRef(null);
  const triedBiometricRef = useRef(false);

  const unlock = useCallback(() => {
    clearFailures();
    setPin('');
    setError('');
    setWaitMs(0);
    setLocked(false);
  }, []);

  const tryBiometric = useCallback(async () => {
    const cfg = readLockConfig();
    if (!cfg?.credentialId) return;
    if (await authenticateBiometric(cfg.credentialId)) unlock();
  }, [unlock]);

  // Bloquea al volver tras más de 5 minutos (o lo configurado) en segundo plano
  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        hiddenAtRef.current = Date.now();
        return;
      }
      const hiddenAt = hiddenAtRef.current;
      hiddenAtRef.current = null;
      if (!isLockEnabled()) { setLocked(false); return; }
      const lockAfterMs = readLockConfig()?.lockAfterMs ?? DEFAULT_LOCK_AFTER_MS;
      if (shouldLockAfterBackground(hiddenAt, Date.now(), lockAfterMs)) {
        triedBiometricRef.current = false;
        setWaitMs(getRemainingWaitMs());
        setLocked(true);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);

  // Primero intenta la biometría; si falla queda el PIN
  useEffect(() => {
    if (!locked || triedBiometricRef.current) return;
    triedBiometricRef.current = true;
    tryBiometric();
  }, [locked, tryBiometric]);

  // Cuenta atrás de la espera por PIN fallido
  useEffect(() => {
    if (!locked || waitMs <= 0) return undefined;
    const timer = window.setInterval(() => setWaitMs(getRemainingWaitMs()), 500);
    return () => window.clearInterval(timer);
  }, [locked, waitMs > 0]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!locked) return null;

  const submit = async (e) => {
    e.preventDefault();
    if (busy || waitMs > 0 || !isValidPin(pin)) return;
    setBusy(true);
    try {
      if (await verifyPin(pin)) {
        unlock();
        return;
      }
      const state = registerFailure();
      const remaining = Math.max(0, state.until - Date.now());
      setWaitMs(remaining);
      setPin('');
      setError(remaining > 0 ? 'PIN incorrecto. Espera antes de volver a intentarlo.' : 'PIN incorrecto.');
    } finally {
      setBusy(false);
    }
  };

  const hasBiometric = !!readLockConfig()?.credentialId;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="App bloqueada"
      className="fixed inset-0 z-[400] bg-background flex items-center justify-center p-6"
    >
      <form onSubmit={submit} className="w-full max-w-xs flex flex-col items-center gap-5 text-center">
        <div className="p-4 bg-accent/10 rounded-2xl border border-accent/20">
          <Lock size={28} className="text-accent" aria-hidden="true" />
        </div>
        <div>
          <h1 className="text-lg font-semibold text-white">Zenith bloqueado</h1>
          <p className="text-xs text-ink-2 mt-1">Introduce tu PIN para continuar.</p>
        </div>

        <Input
          type="password"
          inputMode="numeric"
          autoComplete="off"
          maxLength={8}
          label="PIN"
          placeholder="••••"
          value={pin}
          onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
          disabled={waitMs > 0}
          autoFocus
        />

        {error && <p role="alert" className="text-xs text-red-400">{error}</p>}
        {waitMs > 0 && (
          <p className="text-xs text-ink-2">Demasiados intentos. Reintenta en {Math.ceil(waitMs / 1000)} s.</p>
        )}

        <Button type="submit" className="w-full" disabled={busy || waitMs > 0 || !isValidPin(pin)}>
          Desbloquear
        </Button>
        {hasBiometric && (
          <Button variant="secondary" icon={Fingerprint} className="w-full" onClick={tryBiometric}>
            Usar huella o Face ID
          </Button>
        )}
        {logoutError && <p role="alert" className="text-xs text-red-400">{logoutError}</p>}
        <Button variant="ghost" className="w-full" onClick={onForgotPin} disabled={isLoggingOut}>
          {logoutError ? 'Reintentar cierre de sesión' : 'He olvidado el PIN'}
        </Button>
      </form>
    </div>
  );
};

export default AppLock;
