import { personal, mode } from './repository'
import { DEFAULT_CREATINE, setCreatineOn, type Creatine } from './creatine-logic'
import { CreatineLog } from './creatine'
import { isNativeApp } from './native/platform'
import { permission as pushPermission, subscribe, unsubscribe, sendTest } from './api/push'
import { errorMessage } from './api/client'
import { useState } from 'react'
import {
  type LucideIcon,
  Bell,
  ChevronRight,
  Cloud,
  Database,
  Dumbbell,
  FileText,
  Fingerprint,
  Link2,
  LogOut,
  UserRound,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react'
import { type Manage } from './Access'
import { type Page, type Props, type Profile, days, today, sorted, fmt } from './model'
import { type Problem } from './repository'
import { Header, Modal, Confirm } from './ui'
const links: [Page, LucideIcon, string, string][] = [
  ['profile', UserRound, 'Perfil deportivo', 'Objetivo, disponibilidad y escala de esfuerzo'],
  ['library', Dumbbell, 'Biblioteca', 'Catálogo y ejercicios propios'],
  ['alerts', Bell, 'Recordatorios', 'Entrenamientos, descanso y creatina'],
  ['reports', FileText, 'Informes', 'Personaliza, copia o descarga tus datos'],
  ['backup', Database, 'Copia de seguridad', 'Exportación y recuperación de documentos'],
  ['access', Link2, 'Aplicaciones y tokens', 'Acceso MCP y credenciales'],
  ['security', Fingerprint, 'Bloqueo local', 'PIN y biometría del dispositivo'],
  ['sync', Cloud, 'Sincronización y demo', 'Pendientes, errores y datos de prueba'],
]
export function Settings({ go, exit }: Props & { exit: () => void }) {
  return (
    <>
      <Header title="Ajustes" />
      <div className="settings-grid">
        {[links.slice(0, 4), links.slice(4)].map((group, i) => (
          <div className="panel line-list" key={i}>
            {group.map(([page, Icon, title, text]) => (
              <button className="line-item" key={page} onClick={() => go(page)}>
                <Icon />
                <span>
                  <strong>{title}</strong>
                  <small>{text}</small>
                </span>
                <ChevronRight />
              </button>
            ))}
          </div>
        ))}
      </div>
      <button className="btn mt" onClick={exit}>
        <LogOut />
        Cerrar sesión
      </button>
    </>
  )
}
function Days({ value, onChange }: { value: number[]; onChange: (days: number[]) => void }) {
  return (
    <div className="day-picker">
      {days.map((day, i) => (
        <button
          type="button"
          aria-pressed={value.includes(i)}
          aria-label={day}
          key={i}
          onClick={() => onChange(value.includes(i) ? value.filter((k) => k !== i) : [...value, i])}
        >
          {'LMXJVSD'[i]}
        </button>
      ))}
    </div>
  )
}
export function ProfilePage({ data, patch, go }: Props) {
  const [p, set] = useState<Profile>(data.profile)
  const source = sorted(data.workouts).find((w) => /strava/i.test([w.id, w.source, w.name].join(' ')))
  return (
    <div className="slim">
      <Header title="Perfil deportivo" back={() => go('settings')} />
      <form
        className="panel stack"
        onSubmit={(e) => {
          e.preventDefault()
          patch(
            {
              profile: {
                ...data.profile,
                name: p.name.trim(),
                height: p.height,
                birth: p.birth,
                days: p.days,
                goal: p.goal,
                limits: p.limits,
                notes: p.notes,
                scale: p.scale,
              },
            },
            'Perfil guardado',
          )
        }}
      >
        <label>
          Nombre
          <input
            required
            maxLength={60}
            value={p.name}
            onChange={(e) => set({ ...p, name: e.target.value })}
          />
        </label>
        <div className="pair">
          <label>
            Altura (cm)
            <input
              type="number"
              min={1}
              required
              value={p.height || ''}
              onChange={(e) => set({ ...p, height: +e.target.value })}
            />
          </label>
          <label>
            Nacimiento
            <input
              type="date"
              max={today()}
              value={p.birth}
              onChange={(e) => set({ ...p, birth: e.target.value })}
            />
          </label>
        </div>
        <label>
          Objetivo principal
          <select value={p.goal} onChange={(e) => set({ ...p, goal: e.target.value })}>
            {['Hipertrofia', 'Fuerza', 'Pérdida de grasa', 'Mantenimiento', 'Rendimiento'].map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </label>
        <div className="rule">
          <b>Días disponibles</b>
          <Days value={p.days} onChange={(days) => set({ ...p, days })} />
          <small className="muted">
            La cantidad fija tu meta semanal. El calendario de rutinas se gestiona por separado.
          </small>
        </div>
        <label>
          Escala de esfuerzo
          <select value={p.scale} onChange={(e) => set({ ...p, scale: e.target.value as Profile['scale'] })}>
            <option value="RPE">RPE · Esfuerzo percibido</option>
            <option value="RIR">RIR · Repeticiones en reserva</option>
          </select>
        </label>
        <label>
          Lesiones o limitaciones
          <textarea value={p.limits} onChange={(e) => set({ ...p, limits: e.target.value })} />
        </label>
        <label>
          Notas para la IA
          <textarea value={p.notes} onChange={(e) => set({ ...p, notes: e.target.value })} />
        </label>
        <button className="btn primary" disabled={!p.name.trim()}>
          Guardar perfil
        </button>
      </form>
      <div className="panel mt stack">
        <h2>Strava</h2>
        <p>
          {source
            ? 'Última actividad detectada el ' + fmt(source.date, { dateStyle: 'long' }) + '.'
            : 'Aún no se detecta actividad.'}{' '}
          La fecha no confirma que la importación esté activa.
        </p>
        <button className="btn" onClick={() => go('weight')}>
          Registro de peso <ChevronRight />
        </button>
      </div>
    </div>
  )
}
export function Alerts({ data, patch, go }: Props) {
  const [p, set] = useState(data.profile)
  const real = mode === 'api'
  const [permission, allow] = useState<string>(real ? pushPermission() : 'Concedido'),
    [result, test] = useState(''),
    [busy, wait] = useState(false)
  const creatine = p.creatine ?? DEFAULT_CREATINE,
    setCreatine = (delta: Partial<Creatine>) => set({ ...p, creatine: { ...creatine, ...delta } }),
    [log, showLog] = useState(false)
  const late = creatine.on && !(creatine.time && creatine.last > creatine.time)
  const invalid = p.notify && (!p.notifyDays.length || permission !== 'Concedido')
  return (
    <div className="slim">
      <Header title="Recordatorios" back={() => go('settings')} />
      <div className="panel stack">
        <label className="row">
          <input
            type="checkbox"
            checked={p.notify}
            onChange={(e) => set({ ...p, notify: e.target.checked })}
          />
          Avisos de entrenamiento
        </label>
        {p.notify && (
          <>
            <Days value={p.notifyDays} onChange={(notifyDays) => set({ ...p, notifyDays })} />
            <label>
              Hora
              <input
                type="time"
                value={p.notifyTime}
                onChange={(e) => set({ ...p, notifyTime: e.target.value })}
              />
            </label>
            {real ? (
              <div className="row wrap">
                <span>Permiso de notificaciones: {permission.toLowerCase()}</span>
                {permission === 'Pendiente' && (
                  <button
                    type="button"
                    className="btn"
                    disabled={busy}
                    onClick={async () => {
                      wait(true)
                      try {
                        await subscribe()
                      } catch (e) {
                        test(errorMessage(e, e instanceof Error ? e.message : 'No se pudo activar.'))
                      }
                      allow(pushPermission())
                      wait(false)
                    }}
                  >
                    Permitir
                  </button>
                )}
              </div>
            ) : (
              <label>
                Permiso del navegador (simulación)
                <select value={permission} onChange={(e) => allow(e.target.value)}>
                  {['Concedido', 'Denegado', 'No compatible'].map((v) => (
                    <option key={v}>{v}</option>
                  ))}
                </select>
              </label>
            )}
            {invalid && <p className="error">Elige al menos un día y concede el permiso para continuar.</p>}
          </>
        )}
        <label className="row rule">
          <input
            type="checkbox"
            checked={p.notifyRest}
            onChange={(e) => set({ ...p, notifyRest: e.target.checked })}
          />
          Aviso al terminar cada descanso
        </label>
        <label className="row rule">
          <input type="checkbox" checked={creatine.on} onChange={(e) => setCreatine({ on: e.target.checked })} />
          Recordatorio de creatina
        </label>
        {creatine.on && (
          <>
            <label>
              Primer aviso
              <input type="time" value={creatine.time} onChange={(e) => setCreatine({ time: e.target.value })} />
            </label>
            <label>
              Si no la has marcado, otro a las
              <input type="time" value={creatine.last} onChange={(e) => setCreatine({ last: e.target.value })} />
            </label>
            {late && <p className="error">El segundo aviso tiene que ser más tarde que el primero.</p>}
            <p className="small muted">Todos los días. Los avisos llegan en la app Android de Zenith.</p>
          </>
        )}
        {(data.profile.creatine?.periods.length || !!data.creatine?.length) && (
          <button type="button" className="btn" onClick={() => showLog(true)}>
            Ver registro de creatina
          </button>
        )}
        {log && <CreatineLog data={data} patch={patch} close={() => showLog(false)} />}
        <p className="small muted">
          {real
            ? 'En iPhone, añade la aplicación a la pantalla de inicio. Los recordatorios llegan a los navegadores donde actives el permiso.'
            : 'En iPhone, añade la aplicación a la pantalla de inicio. Esta prueba simula el permiso y el envío sin suscribirte a notificaciones.'}
        </p>
        <button
          className="btn primary"
          disabled={invalid || late || (p.notify && !p.notifyTime) || busy}
          onClick={async () => {
            if (real && (p.notify || p.notifyRest)) {
              wait(true)
              try {
                await subscribe()
              } catch (e) {
                test(errorMessage(e, e instanceof Error ? e.message : 'No se pudieron activar los avisos.'))
              }
              allow(pushPermission())
              wait(false)
            } else if (real && !p.notify && !p.notifyRest) await unsubscribe().catch(() => {})
            if (real && creatine.on && isNativeApp()) {
              const { requestCreatinePermission } = await import('./native/creatine')
              if (!(await requestCreatinePermission().catch(() => false)))
                test('Sin permiso de notificaciones no llegarán los avisos de creatina.')
            }
            patch(
              {
                profile: {
                  ...data.profile,
                  notify: p.notify,
                  notifyDays: p.notifyDays,
                  notifyTime: p.notifyTime,
                  notifyRest: p.notifyRest,
                  creatine: p.creatine && {
                    ...setCreatineOn(
                      data.profile.creatine ?? DEFAULT_CREATINE,
                      p.creatine.on,
                      today(),
                      !!data.creatine?.some((x) => x.date === today()),
                    ),
                    time: p.creatine.time,
                    last: p.creatine.last,
                  },
                },
              },
              'Recordatorios guardados',
            )
          }}
        >
          Guardar avisos
        </button>
        <button
          className="btn"
          disabled={busy}
          onClick={async () => {
            if (real) {
              wait(true)
              try {
                const r = await sendTest()
                test(`${r.sent} envíos · ${r.failed} fallos · ${r.removed} suscripciones caducadas retiradas`)
              } catch (e) {
                test(errorMessage(e, 'No se pudo enviar la prueba.'))
              }
              return wait(false)
            }
            test(
              p.notify && permission === 'Concedido'
                ? '1 envío · 0 fallos · 1 suscripción caducada retirada'
                : '0 envíos · 1 fallo · 0 suscripciones retiradas. Activa los avisos y comprueba el permiso.',
            )
          }}
        >
          Enviar prueba
        </button>
        {result && <p role="status">{result}</p>}
      </div>
    </div>
  )
}
export function Exit({
  store,
  close,
  logout,
}: Pick<Manage, 'store'> & { close: () => void; logout: (clear: boolean) => void }) {
  const [confirm, ask] = useState(false)
  return (
    <Modal title="Cerrar sesión" onClose={close}>
      <div className="stack">
        <p>
          {mode === 'api'
            ? 'Tu historial está en tu cuenta. La copia de este dispositivo se conserva salvo que la borres.'
            : 'La cuenta simulada y su historial confirmado se conservan en este navegador.'}
        </p>
        {!!store.queue.length && (
          <p className="error">
            Hay {store.queue.length} envíos pendientes. Sincronízalos antes de borrar los datos locales.
          </p>
        )}
        <button className="btn dark" onClick={() => logout(false)}>
          Salir conservando la caché
        </button>
        <button className="btn" onClick={() => ask(true)}>
          Salir y borrar datos locales
        </button>
        <button className="btn" onClick={close}>
          Cancelar
        </button>
      </div>
      {confirm && (
        <Confirm
          title="Borrar datos del dispositivo"
          danger
          label="Borrar y salir"
          onClose={() => ask(false)}
          onConfirm={() => logout(true)}
        >
          Se perderán el borrador, los envíos pendientes, el bloqueo y las preferencias locales de informes.
        </Confirm>
      )}
    </Modal>
  )
}
export function Sync({
  store,
  update,
  go,
  recover,
  reset,
  simulateError,
}: Manage & { simulateError: () => void; recover: () => void; reset: (empty: boolean) => void }) {
  const [mode, ask] = useState<boolean>()
  return (
    <div className="slim">
      <Header title="Sincronización" back={() => go('settings')} />
      <div className="panel stack">
        <h2>
          {store.queue.length
            ? store.queue.length + (store.queue.length === 1 ? ' pendiente' : ' pendientes')
            : 'Sin envíos pendientes'}
        </h2>
        {store.queue.map((q) => (
          <div key={q.workout.id} className="rule stack">
            <b>
              {q.workout.name} · {fmt(q.workout.date)}
            </b>
            <p>
              {q.failed ? 'Copia local sin sincronizar' : 'Pendiente de confirmación'} · Intentos {q.attempts}
            </p>
            {q.failed && (
              <button className="btn" onClick={recover}>
                Reintentar subida
              </button>
            )}
          </div>
        ))}
        <button className="btn dark" onClick={recover}>
          <RefreshCw />
          Sincronizar ahora
        </button>
      </div>
      <div className="panel mt stack">
        <div className="row">
          <ShieldCheck />
          <h2>Modo de demostración</h2>
        </div>
        <p>
          La cuenta, la conexión y los permisos se simulan en el navegador. Los datos se guardan localmente,
          sin enviarlos a terceros.
        </p>
        <label>
          Comportamiento del servicio
          <select
            value={store.scenario}
            onChange={(e) => update({ scenario: e.target.value as Problem }, 'Escenario actualizado')}
          >
            <option value="online">Con conexión</option>
            <option value="offline">Sin conexión</option>
            <option value="slow">Sin confirmación en 4 s</option>
            <option value="reject">Rechazo permanente</option>
            <option value="error">Error de guardado</option>
            <option value="update">Actualización disponible</option>
          </select>
        </label>
        <small>
          Para resolver un fallo, vuelve a «Con conexión» y reintenta. Los pendientes se revisan también cada
          minuto.
        </small>
        <button className="btn" onClick={simulateError}>
          Simular fallo al abrir una sección
        </button>
        {!personal && (
          <>
            <button className="btn" onClick={() => ask(true)}>
              Probar con una cuenta vacía
            </button>
            <button className="btn" onClick={() => ask(false)}>
              Restablecer ejemplo
            </button>
          </>
        )}
        <button className="btn" onClick={() => go('backup')}>
          Hacer una copia antes de cambiar
        </button>
      </div>
      {mode !== undefined && (
        <Confirm
          title="Sustituir los datos de prueba"
          danger
          label="Sustituir"
          onClose={() => ask(undefined)}
          onConfirm={() => {
            ask(undefined)
            reset(mode)
          }}
        >
          Se reemplazarán los datos y borradores de esta demostración. Guarda una copia si quieres
          conservarlos.
        </Confirm>
      )}
    </div>
  )
}
