/**
 * Salud: pasos, sueño, pulso y oxígeno que el reloj guarda en Health Connect.
 * La app Android los lee y los sube a la cuenta; en la web se ven en solo lectura.
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import { HeartPulse, Plus, RefreshCw, Settings2, Smartphone, Watch } from 'lucide-react'
import { syncStatus } from '../sync-status-logic'
import { type Props, type Weight, fmt, num, today, uid } from '../model'
import { Header, Empty } from '../ui'
import { Chart } from '../stat-chart'
import '../stats.css'
import { isNativeApp } from '../native/platform'
import { lastUser } from '../api/session'
import {
  type Day,
  type Status,
  type WatchWorkout,
  healthStatus,
  importedIds,
  lastHealthSync,
  listWatchWorkouts,
  loadHealthDays,
  openHealthSettings,
  requestHealthAccess,
  syncHealth,
  watchWorkoutToCardio,
} from './connect'

const int = (n?: number) => (n == null ? '—' : num(Math.round(n), 0))
const sleep = (min?: number) =>
  min == null ? '—' : `${Math.floor(min / 60)} h ${String(Math.round(min % 60)).padStart(2, '0')} min`
const hhmm = (iso?: string) =>
  iso ? new Date(iso).toLocaleTimeString('es-ES', { timeZone: 'Europe/Madrid', hour: '2-digit', minute: '2-digit' }) : ''

function Stat({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="st-stat">
      <span className="kicker">{label}</span>
      <strong>{value}</strong>
      {note && <span className="small muted">{note}</span>}
    </div>
  )
}

/** Añade los pesajes del reloj o la báscula de los días que aún no tienen uno en Zenith. */
export function newWeights(current: Weight[], read: Record<string, number>): Weight[] {
  const taken = new Set(current.map((w) => w.date))
  return Object.entries(read)
    .filter(([date, kg]) => !taken.has(date) && kg > 0)
    .map(([date, kg]) => ({ id: uid(), date, kg: Math.round(kg * 10) / 10, note: 'Health Connect' }))
}

function Native({ data, patch, toast, reload }: Props & { reload: () => void }) {
  const [status, setStatus] = useState<Status>()
  const [busy, wait] = useState(false)
  const [watch, setWatch] = useState<WatchWorkout[]>()
  const [adding, add] = useState('')
  const userId = lastUser()?.id || ''
  const refresh = useCallback(async () => {
    const s = await healthStatus()
    setStatus(s)
    if (s.state === 'ready')
      listWatchWorkouts(await importedIds(data.workouts))
        .then(setWatch)
        .catch(() => setWatch([]))
  }, [data.workouts])
  useEffect(() => void refresh(), [])
  const sync = async (force = false) => {
    wait(true)
    const finish = syncStatus.start('Leyendo Health Connect…')
    try {
      const r = await syncHealth(userId, force)
      finish('done')
      const weights = newWeights(data.weights, r.weights)
      if (weights.length) patch({ weights: [...data.weights, ...weights] })
      toast(
        r.state === 'ready'
          ? `Sincronizado · ${r.days} días${weights.length ? ` · ${weights.length} pesajes` : ''}`
          : 'No se ha dado ningún permiso',
      )
      reload()
      await refresh()
    } catch {
      finish('error')
      toast('No se ha podido sincronizar con Health Connect')
    } finally {
      wait(false)
    }
  }
  if (!status) return null
  if (status.state === 'standalone')
    return (
      <div className="panel row">
        <Smartphone />
        La salud la lee tu app de Zenith, que está instalada en este móvil. Ábrela para traer los últimos datos.
      </div>
    )
  if (status.state === 'unsupported')
    return (
      <div className="panel stack">
        Health Connect no está disponible en este móvil ({status.reason}). Instálalo o actualízalo desde Google Play.
      </div>
    )
  if (status.state === 'needs-permission')
    return (
      <div className="panel stack">
        <h2>Conecta Health Connect</h2>
        <p>
          Zenith leerá pasos, sueño, pulso, oxígeno en sangre, peso y entrenos que guardan tu reloj y otras apps. Solo
          lectura.
        </p>
        <button
          className="btn primary"
          disabled={busy}
          onClick={async () => {
            try {
              await requestHealthAccess()
            } catch {
              toast('No se ha podido abrir Health Connect')
            }
            await sync(true)
          }}
        >
          <HeartPulse /> Dar permisos
        </button>
      </div>
    )
  const last = userId ? lastHealthSync(userId) : null
  return (
    <div className="stack">
      <div className="row wrap">
        <button className="btn dark" disabled={busy} onClick={() => sync()}>
          <RefreshCw className={busy ? 'spinning' : ''} /> {busy ? 'Sincronizando…' : 'Sincronizar'}
        </button>
        <button className="btn" onClick={() => void openHealthSettings()}>
          <Settings2 /> Permisos
        </button>
        {last && (
          <small className="muted">
            Última: {new Date(last).toLocaleString('es-ES', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
          </small>
        )}
      </div>
      {!!watch?.length && (
        <div className="panel stack">
          <div className="row">
            <Watch /> <b>Entrenos del reloj sin añadir</b>
          </div>
          {watch.map((w) => (
            <div key={w.id} className="between rule">
              <span>
                {w.workoutType} · {Math.round(w.duration / 60)} min
                {w.totalDistance ? ` · ${num(w.totalDistance / 1000, 2)} km` : ''}
                <br />
                <small className="muted">
                  {fmt(w.date)} {hhmm(w.startDate)}
                  {w.sourceName ? ` · ${w.sourceName}` : ''}
                </small>
              </span>
              <button
                className="btn"
                style={{ flexShrink: 0, whiteSpace: 'nowrap' }}
                disabled={adding === w.id}
                aria-label="Añadir como cardio"
                onClick={async () => {
                  add(w.id)
                  try {
                    const session = await watchWorkoutToCardio(w)
                    patch({ workouts: [session, ...data.workouts] }, 'Entreno añadido al historial')
                    setWatch((list) => list?.filter((x) => x.id !== w.id))
                  } catch {
                    toast('No se ha podido añadir el entreno')
                  } finally {
                    add('')
                  }
                }}
              >
                <Plus /> Añadir
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

export function Health(props: Props & { online: boolean }) {
  const { go, online } = props
  const [days, setDays] = useState<Day[]>()
  const [failed, fail] = useState(false)
  const load = useCallback(() => {
    if (!online) return setDays([])
    loadHealthDays(90)
      .then((d) => {
        setDays(d)
        fail(false)
      })
      .catch(() => fail(true))
  }, [online])
  useEffect(() => {
    load()
    const again = () => load()
    window.addEventListener('zenith:health-sync', again)
    return () => window.removeEventListener('zenith:health-sync', again)
  }, [load])
  const t = today()
  const list = days || []
  const latest = useMemo(() => [...list].reverse().find((d) => d.date <= t), [days])
  const night = useMemo(() => [...list].reverse().find((d) => d.sleep?.minutes), [days])
  const last14 = list.slice(-14)
  const points = (pick: (d: Day) => number | undefined) =>
    last14.flatMap((d) => (pick(d) != null ? [{ label: fmt(d.date), value: pick(d)! }] : []))
  const stages = night?.sleep
  return (
    <section className="st">
      <Header title="Salud" eyebrow="Health Connect" back={() => go('stats')} />
      <p className="muted">
        {latest
          ? `Datos de ${latest.date === t ? 'hoy' : fmt(latest.date)} desde Health Connect.`
          : 'Pasos, sueño, pulso y oxígeno desde Health Connect.'}
      </p>
      {isNativeApp() ? (
        <Native {...props} reload={load} />
      ) : (
        <div className="panel row">
          <Smartphone />
          Estos datos llegan desde la app de Zenith para Android, que los lee de Health Connect al abrirla.
        </div>
      )}
      {!online && <Empty title="Disponible con tu cuenta">La salud se guarda en tu cuenta de Aether.</Empty>}
      {failed && <p className="error">No se pudieron cargar los datos de salud.</p>}
      {online && days && !latest && !night && <Empty title="Todavía no hay datos de salud" />}
      {(latest || night) && (
        <>
          <div className="st-stats mt">
            <Stat label="Pasos" value={int(latest?.steps)} note={latest?.distanceKm != null ? `${num(latest.distanceKm, 2)} km` : undefined} />
            <Stat
              label="Sueño"
              value={sleep(night?.sleep?.minutes)}
              note={night?.sleep?.start ? `${hhmm(night.sleep.start)} – ${hhmm(night.sleep.end)}` : undefined}
            />
            <Stat
              label="Pulso en reposo"
              value={latest?.restingHr != null ? `${latest.restingHr} lpm` : '—'}
              note={latest?.hrv != null ? `VFC ${latest.hrv} ms` : undefined}
            />
            <Stat
              label="Pulso del día"
              value={latest?.heartRate?.avg != null ? `${latest.heartRate.avg} lpm` : '—'}
              note={
                latest?.heartRate?.min != null
                  ? `mín. ${latest.heartRate.min} · máx. ${latest.heartRate.max ?? '—'}`
                  : undefined
              }
            />
            <Stat
              label="Oxígeno en sangre"
              value={latest?.spo2?.avg != null ? `${num(latest.spo2.avg, 1)} %` : '—'}
              note={latest?.spo2?.min != null ? `mín. ${num(latest.spo2.min, 1)} %` : undefined}
            />
            <Stat label="Calorías activas" value={latest?.activeKcal != null ? `${int(latest.activeKcal)} kcal` : '—'} />
            <Stat label="Respiración" value={latest?.respRate != null ? `${num(latest.respRate, 1)} rpm` : '—'} />
            <Stat label="VO2 máx." value={latest?.vo2max != null ? num(latest.vo2max, 1) : '—'} />
          </div>
          {stages?.deep != null && (
            <div className="panel mt stack">
              <span className="kicker">Fases del sueño · {fmt(night!.date)}</span>
              <div className="st-stats">
                <Stat label="Profundo" value={sleep(stages.deep)} />
                <Stat label="REM" value={sleep(stages.rem)} />
                <Stat label="Ligero" value={sleep(stages.light)} />
                <Stat label="Despierto" value={sleep(stages.awake)} />
              </div>
            </div>
          )}
          <div className="panel mt stack">
            <Chart title="Pasos · 14 días" unit="pasos" kind="bar" decimals={0} points={points((d) => d.steps)} />
          </div>
          <div className="panel mt stack">
            <Chart
              title="Horas de sueño · 14 días"
              unit="h"
              kind="bar"
              points={points((d) => (d.sleep?.minutes != null ? Math.round((d.sleep.minutes / 60) * 10) / 10 : undefined))}
            />
          </div>
          <div className="panel mt stack">
            <Chart title="Pulso en reposo" unit="lpm" decimals={0} points={points((d) => d.restingHr)} />
          </div>
          <div className="panel mt stack">
            <Chart title="Oxígeno en sangre" unit="%" points={points((d) => d.spo2?.avg)} />
          </div>
        </>
      )}
    </section>
  )
}
