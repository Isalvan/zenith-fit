import React, { useState, useEffect } from 'react';
import { Lock } from 'lucide-react';
import { Card } from '../ui/Card';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';
import { useToast } from '../ui/Toast';
import {
  isLockEnabled,
  isValidPin,
  enableLock,
  disableLock,
  isBiometricAvailable,
  registerBiometric
} from '../../utils/appLock';

// Ajuste por dispositivo: Â«Bloquear la app en este dispositivoÂ»
const AppLockSetting = () => {
  const toast = useToast();
  const [enabled, setEnabled] = useState(isLockEnabled);
  const [mode, setMode] = useState('idle'); // idle | setup | disable
  const [pin, setPin] = useState('');
  const [pin2, setPin2] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [biometricAvailable, setBiometricAvailable] = useState(false);
  const [useBiometric, setUseBiometric] = useState(true);

  useEffect(() => {
    let cancelled = false;
    isBiometricAvailable().then((ok) => { if (!cancelled) setBiometricAvailable(ok); });
    return () => { cancelled = true; };
  }, []);

  const reset = () => { setMode('idle'); setPin(''); setPin2(''); setError(''); };
  const onlyDigits = (setter) => (e) => setter(e.target.value.replace(/\D/g, ''));

  const confirmEnable = async () => {
    if (!isValidPin(pin)) { setError('El PIN debe tener entre 4 y 8 dÃ­gitos.'); return; }
    if (pin !== pin2) { setError('Los PIN no coinciden.'); return; }
    setBusy(true);
    try {
      let credentialId = null;
      if (biometricAvailable && useBiometric) {
        credentialId = await registerBiometric();
        if (!credentialId) toast.info?.('No se registrÃ³ la biometrÃ­a; se usarÃ¡ solo el PIN.');
      }
      await enableLock({ pin, credentialId });
      setEnabled(true);
      reset();
      toast('Bloqueo activado en este dispositivo', 'success');
    } catch {
      setError('No se pudo activar el bloqueo.');
    } finally {
      setBusy(false);
    }
  };

  const confirmDisable = async () => {
    setBusy(true);
    try {
      if (await disableLock({ pin })) {
        setEnabled(false);
        reset();
        toast('Bloqueo desactivado', 'success');
      } else {
        setError('PIN incorrecto.');
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="p-4 md:p-6 rounded-2xl border-line bg-surface">
      <div className="flex items-center gap-4 mb-4">
        <div className="p-2 bg-accent/10 rounded-xl">
          <Lock size={18} className="text-accent" />
        </div>
        <div className="flex flex-col">
          <h2 className="text-sm md:text-lg font-semibold text-white/60">Bloquear la app en este dispositivo</h2>
          <p className="text-xs text-ink-2 mt-1 leading-relaxed">
            Pide huella, Face ID o PIN al abrir la app y al volver tras 5 minutos. Es una barrera local de comodidad, no un cifrado de tus datos.
          </p>
        </div>
      </div>

      {mode === 'idle' && (
        <Button variant={enabled ? 'secondary' : 'primary'} onClick={() => setMode(enabled ? 'disable' : 'setup')}>
          {enabled ? 'Desactivar bloqueo' : 'Activar bloqueo'}
        </Button>
      )}

      {mode === 'setup' && (
        <div className="space-y-3">
          <Input type="password" inputMode="numeric" autoComplete="off" maxLength={8} label="Nuevo PIN (4 a 8 dÃ­gitos)"
            value={pin} onChange={onlyDigits(setPin)} />
          <Input type="password" inputMode="numeric" autoComplete="off" maxLength={8} label="Repite el PIN"
            value={pin2} onChange={onlyDigits(setPin2)} />
          {biometricAvailable && (
            <label className="flex items-center gap-2 text-xs text-ink-2">
              <input type="checkbox" checked={useBiometric} onChange={(e) => setUseBiometric(e.target.checked)} />
              Usar tambiÃ©n huella o Face ID
            </label>
          )}
          {error && <p role="alert" className="text-xs text-red-400">{error}</p>}
          <div className="flex gap-2">
            <Button onClick={confirmEnable} disabled={busy}>Guardar</Button>
            <Button variant="ghost" onClick={reset} disabled={busy}>Cancelar</Button>
          </div>
        </div>
      )}

      {mode === 'disable' && (
        <div className="space-y-3">
          <Input type="password" inputMode="numeric" autoComplete="off" maxLength={8} label="PIN actual"
            value={pin} onChange={onlyDigits(setPin)} />
          {error && <p role="alert" className="text-xs text-red-400">{error}</p>}
          <div className="flex gap-2">
            <Button variant="danger" onClick={confirmDisable} disabled={busy}>Desactivar</Button>
            <Button variant="ghost" onClick={reset} disabled={busy}>Cancelar</Button>
          </div>
        </div>
      )}
    </Card>
  );
};

export default AppLockSetting;
