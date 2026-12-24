/**
 * Pantallas de la cuenta real (aether-backend): acceso con Google, sincronización,
 * conexiones MCP y tokens, y la pantalla de consentimiento OAuth del MCP.
 */
import { useEffect, useState } from 'react'
import { AlertTriangle, ArrowRight, Check, Copy, ExternalLink, KeyRound, RefreshCw, ShieldCheck } from 'lucide-react'
import { fmt, today, type Data, type Nav, type Workout } from './model'
import { differences } from './conflict-logic'
import { api, errorMessage } from './api/client'
import type { Conflict, Remote } from './api/sync'
import { Brand } from './Access'
import { Confirm, Header, Modal } from './ui'
import { torso } from './photos'

export function ServerLogin({
  error,
  note,
  hub,
  login,
}: {
  error?: string
  note?: string
  hub?: string
  login: () => Promise<void>
}) {
  const [busy, wait] = useState(false),
    [problem, fail] = useState(error || '')
  return (
    <div className="gate">
      <section style={{ backgroundImage: 'url(' + torso + ')' }} />
      <div className="stack">
        <Brand />
        <h1>Tu entrenamiento</h1>
        <p>Planifica tu semana, registra las series y compara tus marcas.</p>
        {problem && (
          <p role="alert" className="error">
            {problem}
          </p>
        )}
        {!problem && note && <p role="status">{note}</p>}
        {problem && hub && (
          <a className="btn" href={hub}>
            Abrir el Hub <ExternalLink />
          </a>
        )}
        <button
          className="btn primary"
          disabled={busy}
          onClick={async () => {
            wait(true)
            fail('')
            try {
              await login()
            } catch (e) {
              fail(errorMessage(e, e instanceof Error && e.message ? e.message : 'No se pudo entrar. Vuelve a intentarlo.'))
            } finally {
              wait(false)
            }
          }}
        >
          {busy ? 'Comprobando…' : 'Continuar con Google'} <ArrowRight />
        </button>
        <small className="muted">Tus datos se guardan en tu cuenta de Aether y en este dispositivo.</small>
      </div>
    </div>
  )
}

/** La versión de este dispositivo que choca con `conflict`. */
export const localVersion = (data: Data, { key, theirs }: Conflict) =>
  key.startsWith('routine:') ? data.routines.find((r) => r.id === theirs.id) : data.workouts.find((w) => w.id === theirs.id)

/** Cambiada aquí sin conexión y también en otro sitio: enseña lo que cambia y deja elegir (ZENITH-SIN-CONEXION-1). */
export function ConflictChoice({
  data,
  conflict,
  choose,
  close,
}: {
  data: Data
  conflict: Conflict
  choose: (keep: 'mine' | 'theirs') => void
  close: () => void
}) {
  const { theirs } = conflict
  const mine = localVersion(data, conflict)
  if (!mine) return null
  const rows = differences(mine, theirs)
  const what = conflict.key.startsWith('routine:') ? 'rutina' : 'sesión'
  return (
    <Modal title="¿Con cuál te quedas?" onClose={close}>
      <div className="stack">
        <p>
          La {what} «{mine.name}»{'date' in mine && ` del ${fmt((mine as Workout).date, { day: 'numeric', month: 'long' })}`} se cambió
          en este dispositivo sin conexión y también en otro sitio.
        </p>
        {rows.map((r) => (
          <dl key={r.label} className="rule versions">
            <dt>{r.label}</dt>
            <dd>
              <small className="muted">Este dispositivo</small>
              {r.mine}
            </dd>
            <dd>
              <small className="muted">La otra</small>
              {r.theirs}
            </dd>
          </dl>
        ))}
        {!rows.length && <p>Solo cambian detalles, como los descansos o la hora de las series.</p>}
        <button className="btn dark" onClick={() => choose('mine')}>
          Quedarme con la de este dispositivo
        </button>
        <button className="btn" onClick={() => choose('theirs')}>
          Quedarme con la otra
        </button>
        <button className="btn" onClick={close}>
          Decidir más tarde
        </button>
      </div>
    </Modal>
  )
}

export function ServerSync({
  data,
  decide,
  remote,
  go,
  recover,
  reload,
}: {
  data: Data
  decide: (key: string) => void
  remote: Remote
  go: Nav
  recover: () => void
  reload: () => void
}) {
  const [, rerender] = useState(0)
  useEffect(() => remote.subscribe(() => rerender((v) => v + 1)), [remote])
  const pending = remote.pendingLabels()
  const { failed, conflicts } = remote.state
  const pulled = remote.state.pulledAt
  return (
    <div className="slim">
      <Header title="Sincronización" back={() => go('settings')} />
      <div className="panel stack">
        <h2>
          {pending.length
            ? pending.length + (pending.length === 1 ? ' cambio pendiente' : ' cambios pendientes')
            : conflicts.length || failed.length
              ? 'Falta algo por resolver'
              : 'Todo sincronizado'}
        </h2>
        {pending.map((q) => (
          <div key={q.key} className="rule stack">
            <b>{q.label}</b>
            <p>Pendiente de enviar · Intentos {q.attempts}</p>
          </div>
        ))}
        {pulled && (
          <small className="muted">
            Última lectura del servidor: {new Date(pulled).toLocaleString('es-ES', { dateStyle: 'medium', timeStyle: 'short' })}
          </small>
        )}
        <button className="btn dark" onClick={recover}>
          <RefreshCw />
          Sincronizar ahora
        </button>
      </div>
      {!!conflicts.length && (
        <div className="panel mt stack">
          <div className="row">
            <AlertTriangle />
            <h2>Cambiado en dos sitios</h2>
          </div>
          {conflicts.map((c) => (
            <div key={c.key} className="rule between">
              <b>{(localVersion(data, c) || c.theirs).name}</b>
              <button className="btn" onClick={() => decide(c.key)}>
                Elegir versión
              </button>
            </div>
          ))}
        </div>
      )}
      {!!failed.length && (
        <div className="panel mt stack">
          <div className="row">
            <AlertTriangle />
            <h2>Rechazados por el servidor</h2>
          </div>
          {failed.map((f) => (
            <div key={f.key} className="rule stack">
              <b>{f.label}</b>
              <p className="error">{f.message}</p>
            </div>
          ))}
          <p className="small muted">Se conservan en este dispositivo. Corrígelos y vuelve a intentarlo.</p>
          <button className="btn" onClick={() => void remote.retryFailed().then(recover)}>
            Reintentar
          </button>
        </div>
      )}
      <div className="panel mt stack">
        <h2>Datos del servidor</h2>
        <p>Vuelve a descargar tu cuenta. Los cambios pendientes de este dispositivo se conservan.</p>
        <button className="btn" onClick={reload}>
          Volver a descargar
        </button>
        <button className="btn" onClick={() => go('backup')}>
          Copia de seguridad
        </button>
      </div>
    </div>
  )
}

interface Token {
  id: string
  name: string
  write: boolean
  created_at?: string
  expires_at?: string
  last_used_at?: string
  application?: string
}
interface Connection {
  id: string
  client_name: string
  write: boolean
  created_at?: string
  last_used_at?: string
}
const day = (iso?: string) => (iso ? fmt(iso.slice(0, 10), { dateStyle: 'long' }) : '')

export function ServerConnected({ go, toast }: { go: Nav; toast: (m: string) => void }) {
  const [tokens, setTokens] = useState<Token[]>(),
    [apps, setApps] = useState<Connection[]>([]),
    [create, show] = useState(false),
    [write, allow] = useState(false),
    [secret, reveal] = useState(''),
    [revoke, ask] = useState<{ id: string; name: string; kind: 'token' | 'app' }>()
  const load = async () => {
    try {
      const res = await api.get('/account/mcp-tokens')
      setTokens(((res?.data || []) as Token[]).filter((t) => !t.application || t.application === 'zenith'))
      const conn = await api.get('/account/mcp-connections', { application: 'zenith' }).catch(() => null)
      setApps((conn?.data || []) as Connection[])
    } catch (e) {
      setTokens([])
      toast(errorMessage(e, 'No se pudieron cargar los accesos.'))
    }
  }
  useEffect(() => void load(), [])
  async function make() {
    try {
      const res = await api.post('/account/mcp-tokens', {
        application: 'zenith',
        name: write ? 'ChatGPT (lectura y escritura)' : 'ChatGPT (solo lectura)',
        write,
        expires_in_days: 90,
      })
      show(false)
      allow(false)
      reveal(res?.data?.token || '')
      await load()
    } catch (e) {
      toast(errorMessage(e, 'No se pudo generar el token.'))
    }
  }
  return (
    <div className="slim">
      <Header title="Aplicaciones y tokens" back={() => go('settings')} />
      <div className="stack">
        <div className="panel stack">
          <h2>Conexiones MCP</h2>
          <p>
            Conecta ChatGPT u otro cliente MCP desde la propia aplicación con la dirección del servidor MCP de
            Zenith. Te pedirá permiso en esta pantalla.
          </p>
        </div>
        <div className="panel stack">
          <h2>Credenciales</h2>
          <p>
            Permiten consultar tu perfil, entrenamientos, rutinas, peso y récords. La escritura se limita a
            rutinas. Caducan a los 90 días.
          </p>
          <button className="btn dark" onClick={() => show(true)}>
            <KeyRound />
            Generar token
          </button>
        </div>
        <h2>Accesos concedidos</h2>
        {tokens === undefined && <p className="muted">Cargando…</p>}
        {tokens && !tokens.length && !apps.length && <p className="muted">No hay accesos activos.</p>}
        {apps.map((a) => (
          <div key={a.id} className="panel stack">
            <h3>{a.client_name}</h3>
            <span>
              MCP · Lectura{a.write ? ' y escritura de rutinas' : ''}
              {a.created_at ? ' · Desde ' + day(a.created_at) : ''}
            </span>
            {a.last_used_at && <small>Último uso el {day(a.last_used_at)}</small>}
            <button className="btn" onClick={() => ask({ id: a.id, name: a.client_name, kind: 'app' })}>
              Desconectar
            </button>
          </div>
        ))}
        {tokens?.map((t) => (
          <div key={t.id} className="panel stack">
            <h3>{t.name}</h3>
            <span>
              Token · Lectura{t.write ? ' y escritura de rutinas' : ''}
              {t.created_at ? ' · Desde ' + day(t.created_at) : ''}
            </span>
            {t.expires_at && (
              <small>
                {t.expires_at.slice(0, 10) <= today() ? 'Caducó' : 'Caduca'} el {day(t.expires_at)}
              </small>
            )}
            <button className="btn" onClick={() => ask({ id: t.id, name: t.name, kind: 'token' })}>
              Revocar
            </button>
          </div>
        ))}
      </div>
      {create && (
        <Modal title="Nuevo token" onClose={() => show(false)}>
          <div className="stack">
            <p>Por defecto solo se permite la lectura.</p>
            <label className="row">
              <input type="checkbox" checked={write} onChange={(e) => allow(e.target.checked)} />
              Autorizo crear y modificar rutinas
            </label>
            <button className="btn primary" onClick={make}>
              {write ? 'Confirmar escritura y generar' : 'Generar solo lectura'}
            </button>
          </div>
        </Modal>
      )}
      {secret && (
        <Modal title="Token generado" onClose={() => reveal('')}>
          <div className="stack">
            <b>Solo podrás verlo completo ahora.</b>
            <textarea readOnly value={secret} onFocus={(e) => e.target.select()} />
            <button
              className="btn dark"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(secret)
                  toast('Token copiado')
                } catch {
                  toast('Selecciona el texto y cópialo')
                }
              }}
            >
              <Copy />
              Copiar
            </button>
            <button className="btn" onClick={() => reveal('')}>
              <Check />
              Listo
            </button>
          </div>
        </Modal>
      )}
      {revoke && (
        <Confirm
          title="Retirar acceso"
          label={revoke.kind === 'app' ? 'Desconectar' : 'Revocar'}
          danger
          onClose={() => ask(undefined)}
          onConfirm={async () => {
            try {
              await api.delete(
                revoke.kind === 'app' ? `/account/mcp-connections/${revoke.id}` : `/account/mcp-tokens/${revoke.id}`,
              )
              toast('Acceso revocado')
              await load()
            } catch (e) {
              toast(errorMessage(e, 'No se pudo revocar.'))
            }
            ask(undefined)
          }}
        >
          {revoke.name} perderá sus permisos.
        </Confirm>
      )}
    </div>
  )
}

const params = () => Object.fromEntries(new URLSearchParams(location.search))

/** Consentimiento OAuth del MCP: /mcp-authorize con la query que reenvía el backend desde /oauth/authorize. */
export function ServerConsent({ email }: { email: string }) {
  const [request, set] = useState<{ client: string; host: string; write: boolean }>(),
    [error, fail] = useState(''),
    [write, allow] = useState(false),
    [busy, wait] = useState(false)
  useEffect(() => {
    api
      .post('/account/mcp-oauth/preview', { params: params() })
      .then((res) => {
        const d = res?.data || {}
        set({
          client: d.client_name || 'Una aplicación',
          host: d.redirect_host || '',
          write: (d.scopes || []).some((s: string) => s.endsWith('write')),
        })
      })
      .catch((e) =>
        fail(errorMessage(e, 'Esta solicitud no es válida o ha caducado. Vuelve a conectar desde la aplicación.')),
      )
  }, [])
  async function decide(approve: boolean) {
    wait(true)
    try {
      const res = await api.post('/account/mcp-oauth/decision', {
        params: params(),
        approve,
        write: approve && write && !!request?.write,
      })
      location.assign(res.data.redirect_to)
    } catch (e) {
      const back = (e as { body?: { redirect_to?: string } })?.body?.redirect_to
      if (back) return location.assign(back)
      wait(false)
      fail(errorMessage(e, 'No se pudo guardar tu respuesta. Vuelve a intentarlo desde la aplicación.'))
    }
  }
  return (
    <div className="slim">
      <Header title="Solicitud de acceso" />
      <div className="panel stack">
        {error ? (
          <p role="alert" className="error">
            <AlertTriangle /> {error}
          </p>
        ) : !request ? (
          <p>Cargando solicitud…</p>
        ) : (
          <>
            <div className="kicker muted">
              <ShieldCheck /> Conexión MCP
            </div>
            <h2>{request.client}</h2>
            {request.host && (
              <small>
                <ExternalLink /> Después volverás a <b>{request.host}</b>
              </small>
            )}
            <small>Sesión: {email}</small>
            <p>Esta aplicación solicita leer tu perfil, entrenamientos, rutinas, peso y récords.</p>
            {request.write && (
              <label className="row inset">
                <input type="checkbox" checked={write} onChange={(e) => allow(e.target.checked)} />
                Permitir también crear y modificar rutinas
              </label>
            )}
            <small>Podrás revocar el permiso desde Ajustes → Aplicaciones y tokens.</small>
            <div className="row wrap end">
              <button className="btn" disabled={busy} onClick={() => decide(false)}>
                Denegar
              </button>
              <button className="btn primary" disabled={busy} onClick={() => decide(true)}>
                {write ? 'Permitir lectura y escritura' : 'Permitir solo lectura'}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
