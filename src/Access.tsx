import { useEffect, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Copy,
  Fingerprint,
  KeyRound,
  LockKeyhole,
  ShieldCheck,
} from 'lucide-react'
import { add, fmt, today, uid, type Props } from './model'
import { digest, mode, type Device, type Store, type Grant } from './repository'
import { isNativeApp } from './native/platform'
import { biometricAvailable, verifyBiometric } from './native/biometric'

/** En la demo la biometría se simula; en la app Android es la huella o la cara del móvil. */
const simulated = mode === 'demo' && !isNativeApp()
function useBiometric() {
  const [capable, set] = useState(simulated && 'PublicKeyCredential' in window)
  useEffect(() => {
    if (!simulated) void biometricAvailable().then(set)
  }, [])
  return capable
}
import { Modal, Confirm, Header } from './ui'
import { torso } from './photos'
export type Manage = Props & { store: Store; update: (x: Partial<Store>, message?: string) => void }
export function Brand() {
  return (
    <span className="brand">
      <svg aria-hidden="true" viewBox="0 0 42 32">
        <path fill="currentColor" d="M7 1H42L34 9H2ZM18 11H31L13 29H0ZM18 31L26 23H39L34 31Z" />
      </svg>
      <span>
        ZENITH <i>FIT</i>
      </span>
    </span>
  )
}
export function Login({ enter }: { enter: (remember: boolean) => void }) {
  const [step, set] = useState(''),
    [remember, keep] = useState(false),
    [account, which] = useState('Álex Martín')
  const waiting = step === 'Comprobando'
  return (
    <div className="gate">
      <section style={{ backgroundImage: 'url(' + torso + ')' }} />
      <div className="stack">
        <Brand />
        {!step ? (
          <>
            <h1>Tu entrenamiento</h1>
            <p>Planifica tu semana, registra las series y compara tus marcas.</p>
            <button className="btn primary" onClick={() => set('Entrar')}>
              Acceder <ArrowRight />
            </button>
          </>
        ) : (
          <>
            <button
              className="text-action"
              style={{ justifySelf: 'start' }}
              onClick={() => set('')}
              disabled={waiting}
            >
              <ArrowLeft /> Volver
            </button>
            <h1>Acceso</h1>
            <label>
              Cuenta de Google simulada
              <select
                disabled={waiting}
                value={account}
                onChange={(e) => {
                  which(e.target.value)
                  set('Entrar')
                }}
              >
                {['Álex Martín', 'Cuenta sin verificar', 'Cuenta sin autorización', 'Error de conexión'].map(
                  (n) => (
                    <option key={n}>{n}</option>
                  ),
                )}
              </select>
            </label>
            <label className="row">
              <input type="checkbox" checked={remember} onChange={(e) => keep(e.target.checked)} />
              Recordar este dispositivo
            </label>
            {step === 'Denegado' && (
              <p role="alert" className="error">
                {account === 'Cuenta sin verificar'
                  ? 'Verifica tu cuenta para continuar.'
                  : 'Esta cuenta no figura en la lista de acceso.'}
              </p>
            )}
            {step === 'Error' && (
              <p role="alert" className="error">
                No se pudo comprobar el acceso. Elige otra cuenta o reintenta.
              </p>
            )}
            <button
              disabled={waiting}
              className="btn dark"
              onClick={() => {
                set('Comprobando')
                setTimeout(
                  () =>
                    account === 'Álex Martín'
                      ? enter(remember)
                      : set(account === 'Error de conexión' ? 'Error' : 'Denegado'),
                  700,
                )
              }}
            >
              {waiting ? 'Comprobando…' : step === 'Entrar' ? 'Continuar con Google' : 'Reintentar'}
            </button>
          </>
        )}
        <small className="muted">
          Entorno de demostración. La cuenta y sus datos se simulan en este navegador.
        </small>
      </div>
    </div>
  )
}
type UnlockProps = {
  store: Store
  update: Manage['update']
  unlock: () => void
  logout: (clear: boolean) => void
  disable?: boolean
}
export function Unlock({ store, update, unlock, logout, disable }: UnlockProps) {
  const [pin, set] = useState(''),
    [error, fail] = useState(''),
    [tick, refresh] = useState(Date.now()),
    [bio, scan] = useState(false),
    [forget, ask] = useState(false)
  const d = store.device
  const left = Math.max(0, Math.ceil(((d.until || 0) - tick) / 1000))
  useEffect(() => {
    const t = setInterval(() => refresh(Date.now()), 500)
    return () => clearInterval(t)
  }, [])
  const native = async () => {
    if (await verifyBiometric()) ok()
    else fail('No reconocida. Introduce el PIN.')
  }
  // En la app se pide la huella nada más aparecer el bloqueo.
  useEffect(() => {
    if (d.bio && !simulated && isNativeApp() && !disable && !left) void native()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const ok = () => {
    update(
      { device: disable ? {} : { ...d, until: 0, fails: 0 } },
      disable ? 'Bloqueo desactivado' : undefined,
    )
    unlock()
  }
  return (
    <form
      className="stack"
      onSubmit={async (e) => {
        e.preventDefault()
        if (left) return
        if ((await digest(d.salt + pin)) === d.pin) return ok()
        const fails = (d.fails || 0) + 1
        update({
          device: {
            ...d,
            fails,
            until: fails >= 5 ? Date.now() + Math.min(300000, 15000 * 2 ** (fails - 5)) : 0,
          },
        })
        refresh(Date.now())
        fail('PIN incorrecto')
        set('')
      }}
    >
      <label>
        PIN del dispositivo
        <input
          autoComplete="off"
          type="password"
          inputMode="numeric"
          pattern="[0-9]{4,8}"
          required
          maxLength={8}
          value={pin}
          onChange={(e) => set(e.target.value.replace(/\D/g, ''))}
        />
      </label>
      {(error || !!left) && (
        <p role="alert" className="error">
          {left ? 'Espera ' + left + ' s antes de intentarlo de nuevo.' : error}
        </p>
      )}
      <button className="btn dark" disabled={!!left}>
        <LockKeyhole />
        {disable ? 'Verificar y desactivar' : 'Desbloquear'}
      </button>
      {d.bio && (simulated || isNativeApp()) && (
        <button type="button" className="btn" onClick={() => (simulated ? scan(true) : void native())}>
          <Fingerprint />
          Usar biometría
        </button>
      )}
      <button type="button" className="link" onClick={() => ask(true)}>
        He olvidado el PIN
      </button>
      {bio && (
        <Modal title="Simular biometría" onClose={() => scan(false)}>
          <div className="stack">
            <button type="button" className="btn dark" onClick={ok}>
              Identidad confirmada
            </button>
            <button
              type="button"
              className="btn"
              onClick={() => {
                fail('No reconocida. Introduce el PIN.')
                scan(false)
              }}
            >
              Simular fallo
            </button>
          </div>
        </Modal>
      )}
      {forget && (
        <Confirm
          title="Restablecer acceso"
          label="Cerrar sesión"
          onClose={() => ask(false)}
          onConfirm={() => {
            update({ device: {} })
            logout(false)
          }}
        >
          Para retirar el PIN olvidado se cerrará tu sesión. Podrás volver a entrar con tu cuenta simulada.
        </Confirm>
      )}
    </form>
  )
}
export function Security({
  store,
  update,
  go,
  logout,
  lock,
}: Manage & { logout: UnlockProps['logout']; lock: () => void }) {
  const [code, set] = useState(''),
    [again, repeat] = useState(''),
    [bio, enable] = useState(false),
    [disable, ask] = useState(false)
  const capable = useBiometric(),
    label = simulated ? 'biometría simulada' : 'huella o cara'
  return (
    <div className="slim">
      <Header title="Bloqueo local" back={() => go('settings')} />
      <div className="panel stack">
        <p>
          Al abrir la aplicación o volver tras cinco minutos en segundo plano se pedirá tu PIN. El bloqueo no
          cifra el historial.
        </p>
        {store.device.pin ? (
          <>
            <div className="row">
              <ShieldCheck /> Bloqueo activo{store.device.bio && capable ? (simulated ? ' · Biometría simulada' : ' · Huella o cara') : ''}
            </div>
            <button className="btn dark" onClick={lock}>
              Bloquear ahora
            </button>
            {capable && (
              <button
                className="btn"
                onClick={() =>
                  update({ device: { ...store.device, bio: !store.device.bio } }, 'Preferencia guardada')
                }
              >
                {store.device.bio ? 'Quitar' : 'Añadir'} {label}
              </button>
            )}
            <button className="btn" onClick={() => ask(true)}>
              Desactivar bloqueo
            </button>
          </>
        ) : (
          <form
            className="stack"
            onSubmit={async (e) => {
              e.preventDefault()
              if (code !== again) return
              const salt = uid()
              const device: Device = { pin: await digest(salt + code), salt, bio: bio && capable }
              update({ device }, 'PIN guardado')
              set('')
              repeat('')
            }}
          >
            <label>
              Nuevo PIN de 4 a 8 cifras
              <input
                required
                type="password"
                inputMode="numeric"
                pattern="[0-9]{4,8}"
                maxLength={8}
                value={code}
                onChange={(e) => set(e.target.value.replace(/\D/g, ''))}
              />
            </label>
            <label>
              Repetir PIN
              <input
                required
                type="password"
                inputMode="numeric"
                maxLength={8}
                value={again}
                onChange={(e) => repeat(e.target.value)}
              />
            </label>
            {again && again !== code && <p className="error">Los PIN no coinciden.</p>}
            {capable ? (
              <label className="row">
                <input type="checkbox" checked={bio} onChange={(e) => enable(e.target.checked)} />
                Añadir {label}
              </label>
            ) : (
              <small>
                {isNativeApp() || simulated
                  ? 'Este móvil no tiene huella ni cara configuradas.'
                  : 'La huella o la cara solo están disponibles en la app Android.'}
              </small>
            )}
            <button className="btn primary" disabled={again !== code}>
              Activar bloqueo
            </button>
          </form>
        )}
        {disable && (
          <Modal title="Verificar identidad" onClose={() => ask(false)}>
            <Unlock store={store} update={update} unlock={() => ask(false)} logout={logout} disable />
          </Modal>
        )}
      </div>
    </div>
  )
}
const rights = 'Perfil, entrenamientos, rutinas, peso y récords'
export function Consent({ store, go, update }: Manage) {
  const [write, set] = useState(false),
    [denied, deny] = useState(false)
  const params = new URLSearchParams(location.search)
  const scope = params.get('scope')
  const request = !scope || scope.includes('write')
  const name = params.get('client_name') || 'ChatGPT'
  function finish() {
    history.replaceState(null, '', location.pathname.endsWith('/mcp-authorize') ? '/#access' : '#access')
    go('access')
  }
  return (
    <div className="slim">
      <Header title="Solicitud de acceso" />
      <div className="panel stack">
        {denied ? (
          <>
            <h2>Acceso denegado</h2>
            <p>No se han concedido permisos nuevos.</p>
            <button className="btn" onClick={finish}>
              Volver
            </button>
          </>
        ) : (
          <>
            <div className="kicker muted">Conexión MCP simulada</div>
            <h2>{name}</h2>
            <p>Esta aplicación solicita leer los siguientes datos de tu cuenta.</p>
            <b>{rights}</b>
            {request && (
              <label className="row inset">
                <input type="checkbox" checked={write} onChange={(e) => set(e.target.checked)} />
                Permitir también crear y modificar rutinas
              </label>
            )}
            <small>
              Podrás revocar el permiso desde Ajustes. En esta demo los datos permanecen en el navegador.
            </small>
            <div className="row wrap end">
              <button className="btn" onClick={() => deny(true)}>
                Denegar
              </button>
              <button
                className="btn primary"
                onClick={() => {
                  update(
                    {
                      grants: [
                        { id: uid(), name, write: request && write, since: today() },
                        ...store.grants.filter((g) => g.hash || g.name !== name),
                      ],
                    },
                    'Permisos concedidos',
                  )
                  finish()
                }}
              >
                {write ? 'Permitir lectura y escritura' : 'Permitir solo lectura'}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
export function Connected({ store, update, go, toast }: Manage) {
  const [create, show] = useState(false),
    [write, set] = useState(false),
    [name, rename] = useState(''),
    [secret, showSecret] = useState(''),
    [revoke, ask] = useState<Grant>()
  async function make() {
    const token = 'zf_demo_' + uid().replaceAll('-', '') + uid().replaceAll('-', '')
    const hash = await digest(token)
    update({
      grants: [
        { id: uid(), name: name.trim(), write, hash, since: today(), expires: add(today(), 90) },
        ...store.grants,
      ],
    })
    show(false)
    showSecret(token)
    set(false)
    rename('')
  }
  return (
    <div className="slim">
      <Header title="Aplicaciones y tokens" back={() => go('settings')} />
      <div className="stack">
        <div className="panel stack">
          <h2>Conexiones MCP</h2>
          <p>
            La conexión se inicia desde el cliente externo. Revisa aquí la solicitud de ejemplo de ChatGPT.
          </p>
          <button className="btn" onClick={() => go('consent')}>
            Simular solicitud
          </button>
        </div>
        <div className="panel stack">
          <h2>Credenciales</h2>
          <p>
            Permiten consultar {rights.toLowerCase()}. La escritura se limita a rutinas. Los tokens de
            demostración caducan a los 90 días.
          </p>
          <button className="btn dark" onClick={() => show(true)}>
            <KeyRound />
            Generar token
          </button>
        </div>
        <h2>Accesos concedidos</h2>
        {!store.grants.length && <p className="muted">No hay accesos activos.</p>}
        {store.grants.map((g) => (
          <div key={g.id} className="panel stack">
            <h3>{g.name}</h3>
            <span>
              {g.hash ? 'Token' : 'MCP'} · Lectura{g.write ? ' y escritura de rutinas' : ''} · Desde{' '}
              {fmt(g.since)}
            </span>
            {g.expires && (
              <small>
                {g.expires <= today() ? 'Caducó' : 'Caduca'} el {fmt(g.expires, { dateStyle: 'long' })}
              </small>
            )}
            <button className="btn" onClick={() => ask(g)}>
              {g.hash ? 'Revocar' : 'Desconectar'}
            </button>
          </div>
        ))}
      </div>
      {create && (
        <Modal title="Nuevo token de prueba" onClose={() => show(false)}>
          <div className="stack">
            <label>
              Nombre del cliente
              <input value={name} onChange={(e) => rename(e.target.value)} maxLength={75} />
            </label>
            <p>Por defecto solo se permite la lectura.</p>
            <label className="row">
              <input type="checkbox" checked={write} onChange={(e) => set(e.target.checked)} />
              Autorizo crear y modificar rutinas
            </label>
            <button className="btn primary" disabled={!name.trim()} onClick={make}>
              {write ? 'Confirmar escritura y generar' : 'Generar solo lectura'}
            </button>
          </div>
        </Modal>
      )}
      {secret && (
        <Modal title="Token generado" onClose={() => showSecret('')}>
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
            <button className="btn" onClick={() => showSecret('')}>
              <Check />
              Listo
            </button>
          </div>
        </Modal>
      )}
      {revoke && (
        <Confirm
          title="Retirar acceso"
          label="Revocar"
          danger
          onClose={() => ask(undefined)}
          onConfirm={() => {
            update({ grants: store.grants.filter((g) => g.id !== revoke.id) }, 'Acceso revocado')
            ask(undefined)
          }}
        >
          {revoke.name} perderá sus permisos.
        </Confirm>
      )}
    </div>
  )
}
