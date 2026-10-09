import React, { useEffect, useState } from 'react';
import { doc, getDoc, updateDoc, serverTimestamp } from 'firebase/firestore';
import { ShieldCheck, Eye, PencilLine, AlertTriangle, ExternalLink } from 'lucide-react';
import { db, auth } from '../firebase';
import { Card } from './ui/Card';
import { Button } from './ui/Button';
import { safeCompletionUrl } from '../utils/mcpConsent';

const REQUEST_ID = /^zfr_[0-9a-f]{32}$/;

const hostOf = (value) => {
  try {
    return new URL(value).host;
  } catch {
    return value;
  }
};

/**
 * Pantalla de consentimiento OAuth del MCP (ruta /mcp-authorize?request=zfr_…).
 * Lee la solicitud creada por el Worker, la aprueba o deniega con el SDK (firestore.rules
 * verifican que eres tú) y devuelve el navegador al Worker para que emita el código.
 */
const McpAuthorize = ({ onNavigate = (url) => window.location.assign(url) }) => {
  const requestId = new URLSearchParams(window.location.search).get('request') || '';
  const [request, setRequest] = useState(null);
  const [error, setError] = useState(REQUEST_ID.test(requestId) ? '' : 'El enlace de autorización no es válido.');
  const [allowWrite, setAllowWrite] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!REQUEST_ID.test(requestId)) return;
    getDoc(doc(db, 'mcp_oauth_requests', requestId))
      .then((snap) => {
        if (!snap.exists()) {
          setError('Esta solicitud no existe o ha caducado. Vuelve a conectar desde la aplicación que la pidió.');
          return;
        }
        const data = snap.data();
        if (data.decision) {
          setError('Esta solicitud ya se ha respondido.');
          return;
        }
        if (!safeCompletionUrl(data.issuer, requestId)) {
          setError('La solicitud no es válida.');
          return;
        }
        setRequest(data);
      })
      .catch(() => setError('No se pudo cargar la solicitud. Puede que haya caducado (10 minutos).'));
  }, [requestId]);

  const decide = async (decision) => {
    if (!request || busy) return;
    setBusy(true);
    try {
      const wantsWrite = decision === 'approve' && allowWrite && request.scopes?.includes('write');
      await updateDoc(doc(db, 'mcp_oauth_requests', requestId), {
        decision,
        approvedBy: decision === 'approve' ? auth.currentUser.uid : null,
        grantedScopes: decision === 'approve' ? (wantsWrite ? ['read', 'write'] : ['read']) : [],
        approvedAt: serverTimestamp()
      });
      onNavigate(safeCompletionUrl(request.issuer, requestId));
    } catch {
      setBusy(false);
      setError('No se pudo guardar tu respuesta. La solicitud puede haber caducado; vuelve a intentarlo desde la aplicación.');
    }
  };

  return (
    <div className="min-h-screen bg-background text-white flex items-center justify-center p-4">
      <Card className="w-full max-w-md p-6 md:p-8 rounded-3xl border-white/10 bg-white/[0.02] space-y-6">
        <div className="flex items-center gap-3">
          <div className="p-2 rounded-xl bg-accent/10 text-accent"><ShieldCheck size={20} /></div>
          <h1 className="text-sm font-black uppercase tracking-[0.2em] text-white/70">Conectar con ZenithFit</h1>
        </div>

        {error && (
          <p role="alert" className="flex gap-2 text-sm font-bold text-amber-400">
            <AlertTriangle size={16} className="shrink-0 mt-0.5" />{error}
          </p>
        )}

        {!error && !request && <p className="text-sm text-white/40">Cargando solicitud…</p>}

        {!error && request && (
          <>
            <div className="space-y-2">
              <p className="text-lg font-black text-white">
                <span className="text-accent">{request.clientName || 'Una aplicación'}</span> quiere acceder a tu cuenta
              </p>
              <p className="text-xs text-white/50 flex items-center gap-1">
                <ExternalLink size={12} /> Después volverás a <strong className="text-white/80">{hostOf(request.redirectUri)}</strong>
              </p>
              <p className="text-xs text-white/40">Sesión: {auth.currentUser?.email}</p>
            </div>

            <ul className="space-y-3">
              <li className="flex gap-3 text-sm text-white/70">
                <Eye size={18} className="text-accent shrink-0" />
                Ver tu perfil, entrenamientos, rutinas, peso y récords.
              </li>
              {request.scopes?.includes('write') && (
                <li>
                  <label className="flex gap-3 items-start min-h-11 cursor-pointer text-sm text-white/70">
                    <input type="checkbox" className="w-5 h-5 mt-0.5 accent-accent" checked={allowWrite} onChange={(e) => setAllowWrite(e.target.checked)} />
                    <span className="flex gap-2"><PencilLine size={18} className="text-amber-400 shrink-0" />Crear y modificar rutinas (opcional)</span>
                  </label>
                </li>
              )}
            </ul>

            <p className="text-[0.65rem] text-white/40">
              Puedes revocar este acceso cuando quieras en Ajustes → Zenith AI Sync → Apps conectadas.
            </p>

            <div className="grid grid-cols-2 gap-3">
              <Button variant="secondary" onClick={() => decide('deny')} disabled={busy} className="h-12">Cancelar</Button>
              <Button onClick={() => decide('approve')} disabled={busy} className="h-12">{busy ? 'Conectando…' : 'Permitir'}</Button>
            </div>
          </>
        )}
      </Card>
    </div>
  );
};

export default McpAuthorize;
