import React, { useState, useEffect } from 'react';
import { db } from '../../firebase';
import { authSession } from '../../data/session';
import { isApiMode } from '../../data/source';
import { mergeSettings } from '../../data/repos/settings';
import { api, API_BASE, apiErrorMessage } from '../../data/api/client';
import { collection, query, where, getDocs, doc, setDoc, updateDoc, serverTimestamp } from 'firebase/firestore';
import { User, Save, Bell, BellOff, Clock, Calendar, Key, Copy, RefreshCw, Check, ShieldAlert, Trash2 } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { Card } from '../ui/Card';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';
import { useToast } from '../ui/Toast';
import { useConfirm } from '../ui/ConfirmDialog';
import { generateMcpTokenPair, MCP_SCOPES, MAX_TOKEN_LIFETIME_DAYS } from '../../mcp/tokenUtils';
import { COLLECTIONS } from '../../db/models';
import { getTimeZone, isPushSupported, sendTestPushWithApi, subscribeToPush, unsubscribeFromPush } from '../../utils/pushSubscription';
import { PUSH_API_URL } from '../../utils/pushConfig';
import AppLockSetting from '../lock/AppLockSetting';
import { cancelRestPush } from '../../utils/restPush';
import { isNativeApp } from '../../native/platform';

const DAYS = [
    { id: 1, label: 'L' },
    { id: 2, label: 'M' },
    { id: 3, label: 'X' },
    { id: 4, label: 'J' },
    { id: 5, label: 'V' },
    { id: 6, label: 'S' },
    { id: 0, label: 'D' },
];

// Firestore Timestamp, Date o ISO string -> Date
const toDate = (value) => {
  if (!value) return null;
  if (typeof value.toDate === 'function') return value.toDate();
  const d = new Date(value);
  return isNaN(d.getTime()) ? null : d;
};
const mcpServerUrl = () => `${API_BASE || globalThis.location?.origin || ''}/mcp/zenith`;
const fmtDate = (value) => toDate(value)?.toLocaleDateString() ?? '—';

const UserProfileSettings = ({
  notificationEnabled, setNotificationEnabled,
  restPushEnabled = false, setRestPushEnabled,
  notificationTime, setNotificationTime,
  notificationDays = [], setNotificationDays,
  onSave, isSaving
}) => {
  const toast = useToast();
  const confirm = useConfirm();
  const [copiedKey, setCopiedKey] = useState(false);
  const [newlyGeneratedToken, setNewlyGeneratedToken] = useState('');
  const [activeTokens, setActiveTokens] = useState([]);
  const [loadingTokens, setLoadingTokens] = useState(true);
  const [allowWrite, setAllowWrite] = useState(false);
  const [connectedApps, setConnectedApps] = useState([]);
  const [pushBusy, setPushBusy] = useState(false);

  const fetchActiveTokens = async () => {
    if (!authSession.currentUser) return;
    if (isApiMode()) {
      try {
        // Tokens personales de aether-backend para /mcp/zenith.
        const res = await api.get('/account/mcp-tokens');
        setActiveTokens((res?.data || []).filter(t => t.application === 'zenith').map(t => ({
          id: t.id, tokenId: t.name, scopes: t.write ? [MCP_SCOPES.READ, MCP_SCOPES.WRITE] : [MCP_SCOPES.READ],
          createdAt: t.created_at ? new Date(t.created_at) : null, expiresAt: t.expires_at ? new Date(t.expires_at) : null,
          lastUsedAt: t.last_used_at ? new Date(t.last_used_at) : null,
        })));
        // Apps conectadas por OAuth (ChatGPT). Sin ese módulo en el backend, la lista queda vacía.
        const connections = await api.get('/account/mcp-connections', { application: 'zenith' }).catch(() => null);
        setConnectedApps((connections?.data || []).map(c => ({
          id: c.id, clientName: c.client_name, scopes: c.write ? [MCP_SCOPES.READ, MCP_SCOPES.WRITE] : [MCP_SCOPES.READ],
          createdAt: c.created_at ? new Date(c.created_at) : null, lastUsedAt: c.last_used_at ? new Date(c.last_used_at) : null,
        })));
      } catch (err) {
        console.warn('Error fetching active MCP tokens:', err);
      } finally {
        setLoadingTokens(false);
      }
      return;
    }
    try {
      const q = query(
        collection(db, COLLECTIONS.MCP_TOKENS),
        where('userId', '==', authSession.currentUser.uid)
      );
      const snap = await getDocs(q);
      // Los access tokens OAuth se gestionan como "Apps conectadas", no como tokens personales.
      const tokens = snap.docs
        .map(d => ({ id: d.id, ...d.data() }))
        .filter(t => !t.revokedAt && t.kind !== 'oauth');
      setActiveTokens(tokens);

      const grantsSnap = await getDocs(query(
        collection(db, 'mcp_oauth_grants'),
        where('userId', '==', authSession.currentUser.uid)
      ));
      setConnectedApps(grantsSnap.docs
        .map(d => ({ id: d.id, ...d.data() }))
        .filter(g => !g.revokedAt && (toDate(g.expiresAt)?.getTime() ?? 0) > Date.now()));
    } catch (err) {
      console.warn('Error fetching active MCP tokens:', err);
    } finally {
      setLoadingTokens(false);
    }
  };

  useEffect(() => {
    fetchActiveTokens();
  }, []);

  const handleToggleNotifications = async (rest = false) => {
    if (!authSession.currentUser || pushBusy) return;
    const enabled = !(rest ? restPushEnabled : notificationEnabled);
    if (rest && isNativeApp()) {
      // En la app Android el aviso de descanso es una notificación local: no necesita Web Push.
      setPushBusy(true);
      try {
        if (enabled) {
          const { requestNativeRestPermission } = await import('../../native/restAlarm');
          if (!(await requestNativeRestPermission())) {
            toast('Activa las notificaciones de Zenith en los ajustes del móvil.', 'warning');
            return;
          }
        } else {
          await cancelRestPush();
        }
        await mergeSettings(authSession.currentUser.uid, { restPushEnabled: enabled });
        setRestPushEnabled(enabled);
      } catch {
        toast('No se pudo cambiar el aviso de descanso.', 'error');
      } finally {
        setPushBusy(false);
      }
      return;
    }
    if (enabled && !isPushSupported()) {
      toast('Este navegador no admite notificaciones. En iPhone, añade Zenith a la pantalla de inicio.', 'warning');
      return;
    }
    setPushBusy(true);
    try {
      const uid = authSession.currentUser.uid;
      if (enabled) {
        const permission = await Notification.requestPermission();
        if (permission !== 'granted') {
          toast('Se requiere permiso para las notificaciones.', 'warning');
          return;
        }
        await subscribeToPush(uid);
      } else if (!(rest ? notificationEnabled : restPushEnabled)) {
        await unsubscribeFromPush(uid);
      }
      if (rest && !enabled) await cancelRestPush();
      await mergeSettings(uid, {
        ...(rest ? { restPushEnabled: enabled } : { notificationEnabled: enabled, notificationTime, notificationDays }),
        timeZone: getTimeZone(), ...(isApiMode() ? {} : { updatedAt: serverTimestamp() })
      });
      if (rest) setRestPushEnabled(enabled);
      else setNotificationEnabled(enabled);
    } catch {
      toast('No se pudieron actualizar las notificaciones.', 'error');
    } finally {
      setPushBusy(false);
    }
  };

  const handleTestPush = async () => {
    if (!authSession.currentUser || pushBusy) return;
    setPushBusy(true);
    try {
      if (isApiMode()) {
        const { sent, failed, removed } = await sendTestPushWithApi();
        toast(`Prueba: ${sent} enviadas, ${failed} fallidas, ${removed} suscripciones caducadas eliminadas.`, sent ? 'success' : 'warning');
        return;
      }
      const idToken = await authSession.currentUser.getIdToken();
      if (!PUSH_API_URL.startsWith('https://')) throw new Error('Falta configurar el Worker.');
      const response = await fetch(`${PUSH_API_URL.replace(/\/$/, '')}/push/test`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ idToken })
      });
      if (!response.ok) throw new Error('Error al enviar la prueba.');
      const { sent, failed, removed } = await response.json();
      toast(`Prueba: ${sent} enviadas, ${failed} fallidas, ${removed} suscripciones caducadas eliminadas.`, sent ? 'success' : 'warning');
    } catch {
      toast('No se pudo enviar la notificación de prueba.', 'error');
    } finally {
      setPushBusy(false);
    }
  };

  const toggleDay = (dayId) => {
    if (notificationDays.includes(dayId)) {
        setNotificationDays(notificationDays.filter(id => id !== dayId));
    } else {
        setNotificationDays([...notificationDays, dayId]);
    }
  };

  const handleGenerateNewToken = async () => {
    if (!authSession.currentUser) return;
    if (allowWrite) {
      const ok = await confirm({
        title: '¿Generar token con permiso de escritura?',
        message: 'Este token podrá crear y modificar tus rutinas desde ChatGPT u otro cliente MCP.',
        confirmLabel: 'Generar',
      });
      if (!ok) return;
    }
    if (isApiMode()) {
      try {
        const res = await api.post('/account/mcp-tokens', {
          application: 'zenith', name: allowWrite ? 'ChatGPT (lectura y escritura)' : 'ChatGPT (solo lectura)',
          write: allowWrite, expires_in_days: MAX_TOKEN_LIFETIME_DAYS,
        });
        setAllowWrite(false);
        setNewlyGeneratedToken(res?.data?.token || null);
        toast('Nuevo token MCP generado. El backend solo guarda su hash.', 'success');
        await fetchActiveTokens();
      } catch (err) {
        console.error('Error generating MCP token:', err);
        toast(apiErrorMessage(err, 'Error al generar el token MCP.'), 'error');
      }
      return;
    }
    try {
      const scopes = allowWrite ? [MCP_SCOPES.READ, MCP_SCOPES.WRITE] : [MCP_SCOPES.READ];
      const { rawToken, tokenMeta, tokenHash } = await generateMcpTokenPair({
        userId: authSession.currentUser.uid,
        scopes,
        expiresInDays: MAX_TOKEN_LIFETIME_DAYS,
        name: allowWrite ? 'ChatGPT (lectura y escritura)' : 'ChatGPT (solo lectura)'
      });

      // Solo se guarda el hash. Fechas como Timestamp para que las reglas limiten la caducidad.
      const tokenRef = doc(db, COLLECTIONS.MCP_TOKENS, tokenHash);
      await setDoc(tokenRef, {
        tokenId: tokenMeta.tokenId,
        tokenHash,
        userId: tokenMeta.userId,
        name: tokenMeta.name,
        scopes: tokenMeta.scopes,
        createdAt: serverTimestamp(),
        expiresAt: new Date(tokenMeta.expiresAt),
        revokedAt: null,
        lastUsedAt: null
      });
      setAllowWrite(false);

      setNewlyGeneratedToken(rawToken);
      toast('Nuevo token MCP generado y registrado de forma segura (Hash SHA-256).', 'success');
      await fetchActiveTokens();
    } catch (err) {
      console.error('Error generating MCP token:', err);
      toast('Error al generar el token MCP.', 'error');
    }
  };

  const handleRevokeToken = async (tokenHash) => {
    try {
      if (isApiMode()) await api.delete(`/account/mcp-tokens/${tokenHash}`);
      else await updateDoc(doc(db, COLLECTIONS.MCP_TOKENS, tokenHash), { revokedAt: serverTimestamp() });
      toast('Token MCP revocado correctamente.', 'success');
      await fetchActiveTokens();
    } catch (err) {
      console.error('Error revoking token:', err);
      toast('Error al revocar el token MCP.', 'error');
    }
  };

  const handleRevokeApp = async (grantId) => {
    const ok = await confirm({
      title: '¿Desconectar esta aplicación?',
      message: 'Dejará de poder acceder a tus datos inmediatamente.',
      confirmLabel: 'Desconectar',
      tone: 'danger',
    });
    if (!ok) return;
    try {
      if (isApiMode()) await api.delete(`/account/mcp-connections/${grantId}`);
      else await updateDoc(doc(db, 'mcp_oauth_grants', grantId), { revokedAt: serverTimestamp() });
      toast('Aplicación desconectada.', 'success');
      await fetchActiveTokens();
    } catch (err) {
      console.error('Error revoking OAuth grant:', err);
      toast('No se pudo desconectar la aplicación.', 'error');
    }
  };

  const copyKey = (keyToCopy) => {
    if (!keyToCopy) return;
    navigator.clipboard.writeText(keyToCopy);
    setCopiedKey(true);
    setTimeout(() => setCopiedKey(false), 2000);
  };

  return (
    <motion.div
      className="max-w-xl text-left space-y-6"
    >
      <Card className="p-4 md:p-6 rounded-2xl border-line bg-surface">
        <div className="flex items-center gap-4 mb-8">
          <div className="p-2 bg-accent/10 rounded-xl">
            <Key size={18} className="text-accent" />
          </div>
          <div className="flex flex-col">
            <h2 className="text-sm md:text-lg font-semibold text-white/60">Zenith AI Sync (MCP Cloud & ChatGPT)</h2>
            <p className="text-xs text-accent font-semibold mt-1">Conecta con ChatGPT / Claude en Cloudflare Workers Free</p>
          </div>
        </div>

        <div className="space-y-4">
          <div className="p-4 rounded-2xl bg-accent/[0.04] border border-accent/20 space-y-2">
            <p className="text-xs font-semibold text-accent">ChatGPT y otros clientes MCP (recomendado)</p>
            <p className="text-xs text-white/60 leading-relaxed">
              En ChatGPT añade un conector MCP con la URL de tu servidor ({isApiMode() ? <code>{mcpServerUrl()}</code> : <code>https://zenith-mcp.&lt;tu-subdominio&gt;.workers.dev/mcp</code>}) y autenticación <strong>OAuth</strong>.
              ChatGPT abrirá ZenithFit para que inicies sesión y elijas los permisos. No tienes que copiar ninguna clave.
            </p>
          </div>

          <div className="space-y-2">
            <span className="text-xs font-semibold text-white/60">
              Apps conectadas ({connectedApps.length})
            </span>
            {!loadingTokens && connectedApps.length === 0 && (
              <p className="text-xs text-ink-2">Ninguna aplicación conectada.</p>
            )}
            {connectedApps.map(g => (
              <div key={g.id} className="p-3.5 rounded-xl bg-surface border border-line flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs text-white/80 font-bold truncate">{g.clientName || 'Aplicación'}</p>
                  <p className="text-xs text-ink-2 ">
                    {(g.scopes || []).includes(MCP_SCOPES.WRITE) ? 'Lectura y escritura' : 'Solo lectura'}
                    {' · '}Conectada: {fmtDate(g.createdAt)} · Último uso: {g.lastUsedAt ? fmtDate(g.lastUsedAt) : '—'}
                  </p>
                </div>
                <button
                  onClick={() => handleRevokeApp(g.id)}
                  className="min-h-11 px-3 text-xs font-semibold text-red-400/80 hover:text-red-400 hover:bg-red-500/10 rounded-lg transition-colors"
                >
                  Desconectar
                </button>
              </div>
            ))}
          </div>


          <p className="text-xs text-ink-2 pt-4 leading-relaxed">
            <strong className="text-white/70">Tokens personales</strong> {isApiMode()
              ? <>(clientes que no usan OAuth, como Claude Code: cabecera <code>Authorization: Bearer &lt;token&gt;</code> contra <code>{mcpServerUrl()}</code>)</>
              : <>(solo para clientes locales como el adaptador <code>zenith-mcp</code>)</>}: la clave nunca se guarda en texto claro; solo su hash SHA-256.
          </p>

          <div className="p-4 rounded-2xl bg-surface border border-line space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-white/70">Permisos (Scopes)</span>
              <div className="flex flex-wrap gap-2">
                <span className="px-2 py-1 rounded-md bg-accent/20 text-accent text-xs font-bold">Lectura (Perfil/Historial/Rutinas)</span>
                <span className="px-2 py-1 rounded-md bg-surface-3 text-white/80 text-xs font-bold">Escritura (Crear/Editar Rutinas)</span>
              </div>
            </div>
            <p className="text-xs text-ink-2">
              Configura el cliente local con <code>ZENITH_MCP_URL</code> y <code>ZENITH_MCP_TOKEN</code> (ver <code>zenith-mcp/README.md</code>).
            </p>
          </div>

          {newlyGeneratedToken && (
            <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/20 space-y-3">
              <div className="flex items-center gap-2 text-amber-400 font-bold text-xs ">
                <ShieldAlert size={16} />
                <span>¡Copia esta clave ahora!</span>
              </div>
              <p className="text-xs text-white/70">
                Por razones de seguridad, esta es la única vez que verás la clave completa en texto plano.
              </p>
              <div className="flex items-center gap-2">
                <Input
                  type="text"
                  value={newlyGeneratedToken}
                  readOnly
                  className="font-mono text-base h-12 bg-black/60 border-amber-500/30 text-amber-300 pr-12"
                />
                <button
                  onClick={() => copyKey(newlyGeneratedToken)}
                  className="h-12 px-4 flex items-center gap-2 bg-amber-500 text-black font-semibold text-xs rounded-xl hover:bg-amber-400 transition-colors"
                >
                  {copiedKey ? <Check size={16} /> : <Copy size={16} />}
                  <span>{copiedKey ? 'Copiada' : 'Copiar'}</span>
                </button>
              </div>
            </div>
          )}

          <label className="flex items-start gap-3 min-h-11 cursor-pointer text-xs text-white/60 pt-2">
            <input
              type="checkbox"
              className="w-5 h-5 mt-0.5 accent-accent"
              checked={allowWrite}
              onChange={(e) => setAllowWrite(e.target.checked)}
            />
            <span>
              <strong className="text-white/80">Permitir escritura</strong> (crear y editar rutinas). Por defecto el token es de solo lectura.
              Caduca a los {MAX_TOKEN_LIFETIME_DAYS} días.
            </span>
          </label>

          <div className="flex items-center justify-between pt-2">
            <span className="text-xs font-semibold text-white/60">
              Tokens Registrados ({activeTokens.length})
            </span>
            <button
              onClick={handleGenerateNewToken}
              className="px-4 py-2.5 flex items-center gap-2 bg-accent text-black font-semibold text-xs rounded-xl transition-all hover:bg-accent/90 cursor-pointer"
            >
              <RefreshCw size={14} />
              <span>Generar Nuevo Token</span>
            </button>
          </div>

          {!loadingTokens && activeTokens.length > 0 && (
            <div className="space-y-2 pt-2">
              {activeTokens.map(t => (
                <div key={t.id} className="p-3.5 rounded-xl bg-surface border border-line flex items-center justify-between">
                  <div>
                    <p className="text-xs font-mono text-white/80 font-bold">
                      {t.tokenId || `mcp_${t.id.slice(0, 12)}`}
                    </p>
                    <p className="text-xs text-ink-2 ">
                      {(t.scopes || []).includes(MCP_SCOPES.WRITE) ? 'Lectura y escritura' : 'Solo lectura'}
                      {' · '}Creado: {fmtDate(t.createdAt)} · Expira: {fmtDate(t.expiresAt)}
                      {' · '}Último uso: {t.lastUsedAt ? fmtDate(t.lastUsedAt) : 'nunca'}
                      {toDate(t.expiresAt) && toDate(t.expiresAt) < new Date() ? ' · CADUCADO' : ''}
                    </p>
                  </div>
                  <button
                    onClick={() => handleRevokeToken(t.id)}
                    className="p-2 text-red-400/60 hover:text-red-400 hover:bg-red-500/10 rounded-lg transition-colors"
                    title="Revocar Token"
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              ))}
            </div>
          )}

          {!loadingTokens && activeTokens.length === 0 && !newlyGeneratedToken && (
            <p className="text-xs text-ink-2 font-bold mt-2">
              No hay tokens MCP activos. Pulsa &quot;Generar Nuevo Token&quot; para crear uno.
            </p>
          )}
        </div>
      </Card>

      <Card className="p-4 md:p-6 rounded-2xl border-line bg-surface">
        <div className="flex items-center gap-4 mb-8">
          <div className="p-2 bg-accent/10 rounded-xl">
            <Bell size={18} className="text-accent" />
          </div>
          <h2 className="text-sm md:text-lg font-semibold text-white/60">Recordatorios</h2>
        </div>

        <div className="space-y-8">
            <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-2xl bg-surface border border-line">
                <div className="flex items-center gap-4">
                    <div className={`p-3 rounded-xl transition-colors ${notificationEnabled ? 'bg-accent/20 text-accent' : 'bg-surface-2 text-ink-3'}`}>
                        {notificationEnabled ? <Bell size={20} /> : <BellOff size={20} />}
                    </div>
                    <div>
                        <p className="text-xs font-semibold text-white/80">Notificaciones</p>
                        <p className="text-xs font-bold text-ink-3 ">Avisos de sesión en tu móvil</p>
                    </div>
                </div>
                <button
                  onClick={() => handleToggleNotifications()}
                  disabled={pushBusy}
                  aria-label="Activar notificaciones"
                  role="switch"
                  aria-checked={notificationEnabled}
                  className={`w-12 h-6 rounded-full transition-all relative ${notificationEnabled ? 'bg-accent' : 'bg-surface-3'}`}
                >
                    <motion.div
                      animate={{ x: notificationEnabled ? 24 : 4 }}
                      className="absolute top-1 w-4 h-4 bg-white rounded-full shadow-lg"
                    />
                </button>
                {(notificationEnabled || restPushEnabled) && (
                  <button onClick={handleTestPush} disabled={pushBusy}
                    className="min-h-11 px-3 text-xs font-semibold text-accent disabled:opacity-50">
                    Enviar prueba
                  </button>
                )}
            </div>

            <div className="flex items-center justify-between gap-3 p-4 rounded-2xl bg-surface border border-line">
                <p className="text-xs font-semibold text-white/80">Avisar al terminar el descanso</p>
                <button type="button" role="switch" aria-label="Avisar al terminar el descanso"
                  aria-checked={restPushEnabled} disabled={pushBusy} onClick={() => handleToggleNotifications(true)}
                  className={`w-12 h-6 rounded-full relative ${restPushEnabled ? 'bg-accent' : 'bg-surface-3'}`}>
                  <span className={`absolute top-1 w-4 h-4 bg-white rounded-full ${restPushEnabled ? 'left-7' : 'left-1'}`} />
                </button>
            </div>

            <AnimatePresence>
                {notificationEnabled && (
                    <motion.div
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: 'auto' }}
                        exit={{ opacity: 0, height: 0 }}
                        className="space-y-6 pt-4 border-t border-line"
                    >
                        <div className="space-y-4">
                          <div className="flex items-center gap-2 text-xs font-semibold text-ink-3 ">
                              <Calendar size={12} />
                              <span>Días de Entrenamiento</span>
                          </div>
                          <div className="flex justify-between gap-1">
                            {DAYS.map(day => (
                                <button
                                    key={day.id}
                                    onClick={() => toggleDay(day.id)}
                                    className={`flex-1 aspect-square rounded-xl text-xs font-black transition-all border ${
                                        notificationDays.includes(day.id)
                                            ? 'bg-accent border-accent text-black '
                                            : 'bg-surface-2 border-line text-ink-2 hover:bg-surface-3'
                                    }`}
                                >
                                    {day.label}
                                </button>
                            ))}
                          </div>
                        </div>

                        <div className="space-y-4">
                          <div className="flex items-center gap-2 text-xs font-semibold text-ink-3 ">
                              <Clock size={12} />
                              <span>Hora del Recordatorio</span>
                          </div>
                          <Input
                              type="time"
                              value={notificationTime}
                              onChange={(e) => setNotificationTime(e.target.value)}
                              className="bg-surface border-line font-bold"
                          />
                        </div>
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
      </Card>

      <AppLockSetting />

      <Button
        onClick={onSave}
        disabled={isSaving}
        className="w-full py-5 md:py-6 font-semibold bg-accent text-black "
        icon={Save}
      >
        {isSaving ? 'Guardando...' : 'Aplicar Ajustes'}
      </Button>
    </motion.div>
  );
};

export default UserProfileSettings;
