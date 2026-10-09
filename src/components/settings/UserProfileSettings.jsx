import React, { useState, useEffect } from 'react';
import { db, auth } from '../../firebase';
import { collection, query, where, getDocs, doc, setDoc, updateDoc, serverTimestamp } from 'firebase/firestore';
import { User, Save, Bell, BellOff, Clock, Calendar, Key, Copy, RefreshCw, Check, ShieldAlert, Trash2 } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { Card } from '../ui/Card';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';
import { useToast } from '../ui/Toast';
import { generateMcpTokenPair, MCP_SCOPES, MAX_TOKEN_LIFETIME_DAYS } from '../../mcp/tokenUtils';
import { COLLECTIONS } from '../../db/models';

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
const fmtDate = (value) => toDate(value)?.toLocaleDateString() ?? '—';

const UserProfileSettings = ({
  weeklyTarget, setWeeklyTarget,
  notificationEnabled, setNotificationEnabled,
  notificationTime, setNotificationTime,
  notificationDays = [], setNotificationDays,
  onSave, isSaving
}) => {
  const toast = useToast();
  const [copiedKey, setCopiedKey] = useState(false);
  const [newlyGeneratedToken, setNewlyGeneratedToken] = useState('');
  const [activeTokens, setActiveTokens] = useState([]);
  const [loadingTokens, setLoadingTokens] = useState(true);
  const [allowWrite, setAllowWrite] = useState(false);
  const [connectedApps, setConnectedApps] = useState([]);

  const fetchActiveTokens = async () => {
    if (!auth.currentUser) return;
    try {
      const q = query(
        collection(db, COLLECTIONS.MCP_TOKENS),
        where('userId', '==', auth.currentUser.uid)
      );
      const snap = await getDocs(q);
      // Los access tokens OAuth se gestionan como "Apps conectadas", no como tokens personales.
      const tokens = snap.docs
        .map(d => ({ id: d.id, ...d.data() }))
        .filter(t => !t.revokedAt && t.kind !== 'oauth');
      setActiveTokens(tokens);

      const grantsSnap = await getDocs(query(
        collection(db, 'mcp_oauth_grants'),
        where('userId', '==', auth.currentUser.uid)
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

  const handleToggleNotifications = async () => {
    if (!notificationEnabled) {
      if ('Notification' in window) {
        const permission = await Notification.requestPermission();
        if (permission === 'granted') {
          setNotificationEnabled(true);
        } else {
          toast('Se requiere permiso para las notificaciones.', 'warning');
        }
      } else {
        toast('Este navegador no soporta notificaciones.', 'warning');
      }
    } else {
      setNotificationEnabled(false);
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
    if (!auth.currentUser) return;
    if (allowWrite && !window.confirm(
      'Este token podrá CREAR y MODIFICAR tus rutinas desde ChatGPT u otro cliente MCP. ¿Generarlo con permiso de escritura?'
    )) return;
    try {
      const scopes = allowWrite ? [MCP_SCOPES.READ, MCP_SCOPES.WRITE] : [MCP_SCOPES.READ];
      const { rawToken, tokenMeta, tokenHash } = await generateMcpTokenPair({
        userId: auth.currentUser.uid,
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
      const tokenRef = doc(db, COLLECTIONS.MCP_TOKENS, tokenHash);
      await updateDoc(tokenRef, { revokedAt: serverTimestamp() });
      toast('Token MCP revocado correctamente.', 'success');
      await fetchActiveTokens();
    } catch (err) {
      console.error('Error revoking token:', err);
      toast('Error al revocar el token MCP.', 'error');
    }
  };

  const handleRevokeApp = async (grantId) => {
    if (!window.confirm('¿Desconectar esta aplicación? Dejará de poder acceder a tus datos inmediatamente.')) return;
    try {
      await updateDoc(doc(db, 'mcp_oauth_grants', grantId), { revokedAt: serverTimestamp() });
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
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -10 }}
      className="max-w-xl text-left space-y-6"
    >
      <Card className="p-6 md:p-10 rounded-3xl md:rounded-[2.5rem] border-white/5 bg-white/[0.01]">
        <div className="flex items-center gap-4 mb-8">
          <div className="p-2 bg-accent/10 rounded-xl">
            <User size={18} className="text-accent" />
          </div>
          <h2 className="text-sm md:text-lg font-black tracking-[0.2em] uppercase text-white/60">Perfil de Entrenamiento</h2>
        </div>

        <div className="space-y-8">
          <div className="space-y-4">
            <label className="text-[0.65rem] font-black text-white/30 uppercase tracking-[0.2em] block">
              Objetivo Semanal de Sesiones
            </label>
            <p className="text-xs text-white/40 mb-2">Define tu meta de adherencia por semana (ej: 4).</p>
            <Input
              type="number"
              inputMode="numeric"
              value={weeklyTarget}
              onChange={(e) => setWeeklyTarget(e.target.value)}
              className="text-xl md:text-2xl font-black h-16 bg-white/[0.02] border-white/10 focus:border-accent"
            />
          </div>
        </div>
      </Card>

      <Card className="p-6 md:p-10 rounded-3xl md:rounded-[2.5rem] border-white/5 bg-white/[0.01]">
        <div className="flex items-center gap-4 mb-8">
          <div className="p-2 bg-accent/10 rounded-xl">
            <Key size={18} className="text-accent" />
          </div>
          <div className="flex flex-col">
            <h2 className="text-sm md:text-lg font-black tracking-[0.2em] uppercase text-white/60">Zenith AI Sync (MCP Cloud & ChatGPT)</h2>
            <p className="text-[0.6rem] text-accent uppercase tracking-widest font-black mt-1">Conecta con ChatGPT / Claude en Cloudflare Workers Free</p>
          </div>
        </div>

        <div className="space-y-4">
          <div className="p-4 rounded-2xl bg-accent/[0.04] border border-accent/20 space-y-2">
            <p className="text-[0.65rem] font-black uppercase tracking-widest text-accent">ChatGPT y otros clientes MCP (recomendado)</p>
            <p className="text-xs text-white/60 leading-relaxed">
              En ChatGPT añade un conector MCP con la URL de tu servidor (<code>https://zenith-mcp.&lt;tu-subdominio&gt;.workers.dev/mcp</code>) y autenticación <strong>OAuth</strong>.
              ChatGPT abrirá ZenithFit para que inicies sesión y elijas los permisos. No tienes que copiar ninguna clave.
            </p>
          </div>

          <div className="space-y-2">
            <span className="text-[0.65rem] font-black uppercase tracking-widest text-white/60">
              Apps conectadas ({connectedApps.length})
            </span>
            {!loadingTokens && connectedApps.length === 0 && (
              <p className="text-[0.65rem] text-white/30">Ninguna aplicación conectada.</p>
            )}
            {connectedApps.map(g => (
              <div key={g.id} className="p-3.5 rounded-xl bg-white/[0.02] border border-white/5 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs text-white/80 font-bold truncate">{g.clientName || 'Aplicación'}</p>
                  <p className="text-[0.55rem] text-white/30 uppercase tracking-wider">
                    {(g.scopes || []).includes(MCP_SCOPES.WRITE) ? 'Lectura y escritura' : 'Solo lectura'}
                    {' · '}Conectada: {fmtDate(g.createdAt)} · Último uso: {g.lastUsedAt ? fmtDate(g.lastUsedAt) : '—'}
                  </p>
                </div>
                <button
                  onClick={() => handleRevokeApp(g.id)}
                  className="min-h-11 px-3 text-[0.6rem] font-black uppercase tracking-wider text-red-400/80 hover:text-red-400 hover:bg-red-500/10 rounded-lg transition-colors"
                >
                  Desconectar
                </button>
              </div>
            ))}
          </div>

          <p className="text-xs text-white/50 pt-4 leading-relaxed">
            <strong className="text-white/70">Tokens personales</strong> (solo para clientes locales como el adaptador <code>zenith-mcp</code>): la clave nunca se guarda en texto claro; solo su hash SHA-256.
          </p>

          <div className="p-4 rounded-2xl bg-white/[0.02] border border-white/5 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-[0.65rem] font-black uppercase tracking-widest text-white/70">Permisos (Scopes)</span>
              <div className="flex gap-2">
                <span className="px-2 py-1 rounded-md bg-accent/20 text-accent text-[0.6rem] font-bold">Lectura (Perfil/Historial/Rutinas)</span>
                <span className="px-2 py-1 rounded-md bg-white/10 text-white/80 text-[0.6rem] font-bold">Escritura (Crear/Editar Rutinas)</span>
              </div>
            </div>
            <p className="text-[0.65rem] text-white/40">
              Configura el cliente local con <code>ZENITH_MCP_URL</code> y <code>ZENITH_MCP_TOKEN</code> (ver <code>zenith-mcp/README.md</code>).
            </p>
          </div>

          {newlyGeneratedToken && (
            <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/20 space-y-3">
              <div className="flex items-center gap-2 text-amber-400 font-bold text-xs uppercase tracking-wider">
                <ShieldAlert size={16} />
                <span>¡Copia esta clave ahora!</span>
              </div>
              <p className="text-[0.65rem] text-white/70">
                Por razones de seguridad, esta es la única vez que verás la clave completa en texto plano.
              </p>
              <div className="flex items-center gap-2">
                <Input
                  type="text"
                  value={newlyGeneratedToken}
                  readOnly
                  className="font-mono text-xs h-12 bg-black/60 border-amber-500/30 text-amber-300 pr-12"
                />
                <button
                  onClick={() => copyKey(newlyGeneratedToken)}
                  className="h-12 px-4 flex items-center gap-2 bg-amber-500 text-black font-black text-xs uppercase rounded-xl hover:bg-amber-400 transition-colors"
                >
                  {copiedKey ? <Check size={16} /> : <Copy size={16} />}
                  <span>{copiedKey ? 'Copiada' : 'Copiar'}</span>
                </button>
              </div>
            </div>
          )}

          <label className="flex items-start gap-3 min-h-11 cursor-pointer text-[0.65rem] text-white/60 pt-2">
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
            <span className="text-[0.65rem] font-black uppercase tracking-widest text-white/60">
              Tokens Registrados ({activeTokens.length})
            </span>
            <button
              onClick={handleGenerateNewToken}
              className="px-4 py-2.5 flex items-center gap-2 bg-accent text-black font-black text-xs uppercase tracking-wider rounded-xl transition-all shadow-[0_0_15px_rgba(var(--accent-rgb),0.2)] hover:bg-accent/90 cursor-pointer"
            >
              <RefreshCw size={14} />
              <span>Generar Nuevo Token</span>
            </button>
          </div>

          {!loadingTokens && activeTokens.length > 0 && (
            <div className="space-y-2 pt-2">
              {activeTokens.map(t => (
                <div key={t.id} className="p-3.5 rounded-xl bg-white/[0.02] border border-white/5 flex items-center justify-between">
                  <div>
                    <p className="text-[0.65rem] font-mono text-white/80 font-bold">
                      {t.tokenId || `mcp_${t.id.slice(0, 12)}`}
                    </p>
                    <p className="text-[0.55rem] text-white/30 uppercase tracking-wider">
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
            <p className="text-[0.65rem] text-white/30 uppercase font-bold tracking-wider mt-2">
              No hay tokens MCP activos. Pulsa &quot;Generar Nuevo Token&quot; para crear uno.
            </p>
          )}
        </div>
      </Card>

      <Card className="p-6 md:p-10 rounded-3xl md:rounded-[2.5rem] border-white/5 bg-white/[0.01]">
        <div className="flex items-center gap-4 mb-8">
          <div className="p-2 bg-accent/10 rounded-xl">
            <Bell size={18} className="text-accent" />
          </div>
          <h2 className="text-sm md:text-lg font-black tracking-[0.2em] uppercase text-white/60">Recordatorios</h2>
        </div>

        <div className="space-y-8">
            <div className="flex items-center justify-between p-4 rounded-2xl bg-white/[0.03] border border-white/5">
                <div className="flex items-center gap-4">
                    <div className={`p-3 rounded-xl transition-colors ${notificationEnabled ? 'bg-accent/20 text-accent' : 'bg-white/5 text-white/20'}`}>
                        {notificationEnabled ? <Bell size={20} /> : <BellOff size={20} />}
                    </div>
                    <div>
                        <p className="text-[0.65rem] font-black uppercase tracking-widest text-white/80">Notificaciones</p>
                        <p className="text-[0.6rem] font-bold text-white/20 uppercase">Avisos de sesión en tu móvil</p>
                    </div>
                </div>
                <button
                  onClick={handleToggleNotifications}
                  className={`w-12 h-6 rounded-full transition-all relative ${notificationEnabled ? 'bg-accent' : 'bg-white/10'}`}
                >
                    <motion.div
                      animate={{ x: notificationEnabled ? 24 : 4 }}
                      className="absolute top-1 w-4 h-4 bg-white rounded-full shadow-lg"
                    />
                </button>
            </div>

            <AnimatePresence>
                {notificationEnabled && (
                    <motion.div
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: 'auto' }}
                        exit={{ opacity: 0, height: 0 }}
                        className="space-y-6 pt-4 border-t border-white/5"
                    >
                        <div className="space-y-4">
                          <div className="flex items-center gap-2 text-[0.6rem] font-black text-white/20 uppercase tracking-[0.2em]">
                              <Calendar size={12} />
                              <span>Días de Entrenamiento</span>
                          </div>
                          <div className="flex justify-between gap-1">
                            {DAYS.map(day => (
                                <button
                                    key={day.id}
                                    onClick={() => toggleDay(day.id)}
                                    className={`flex-1 aspect-square rounded-xl text-[0.65rem] font-black transition-all border ${
                                        notificationDays.includes(day.id)
                                            ? 'bg-accent border-accent text-black shadow-[0_0_15px_rgba(var(--accent-rgb),0.3)]'
                                            : 'bg-white/5 border-white/10 text-white/40 hover:bg-white/10'
                                    }`}
                                >
                                    {day.label}
                                </button>
                            ))}
                          </div>
                        </div>

                        <div className="space-y-4">
                          <div className="flex items-center gap-2 text-[0.6rem] font-black text-white/20 uppercase tracking-[0.2em]">
                              <Clock size={12} />
                              <span>Hora del Recordatorio</span>
                          </div>
                          <Input
                              type="time"
                              value={notificationTime}
                              onChange={(e) => setNotificationTime(e.target.value)}
                              className="bg-white/[0.03] border-white/10 font-bold"
                          />
                        </div>
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
      </Card>

      <Button
        onClick={onSave}
        disabled={isSaving}
        className="w-full py-5 md:py-6 font-black uppercase tracking-widest bg-accent text-black shadow-[0_10px_30px_rgba(var(--accent-rgb),0.2)]"
        icon={Save}
      >
        {isSaving ? 'Guardando...' : 'Aplicar Ajustes'}
      </Button>
    </motion.div>
  );
};

export default UserProfileSettings;
