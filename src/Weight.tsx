import { useState } from 'react'
import { Plus, Pencil, Target, ChevronRight } from 'lucide-react'
import { type Props, type Weight as Log, add, uid, now, today, num, monday, desc, dateOf, fmt } from './model'
import { Confirm, Empty, Header, Modal, Tabs } from './ui'
import { Chart } from './chart'
export function aggregate(logs: Log[], type: string) {
  const grouped = new Map<string, number[]>()
  for (const w of logs) {
    const key = type === 'Semanal' ? monday(w.date) : type === 'Mensual' ? w.date.slice(0, 7) + '-01' : w.date
    grouped.set(key, [...(grouped.get(key) || []), w.kg])
  }
  return [...grouped]
    .map(([date, kg]) => ({ date, y: kg.reduce((n, k) => n + k, 0) / kg.length }))
    .sort((a, b) => a.date.localeCompare(b.date))
}
const delta = (diff: number) => (diff > 0 ? '+' : '') + num(diff, 2) + ' kg'
export function Weight({ data, patch }: Props) {
  const { profile, weights } = data
  const day = today(),
    logs = [...weights].sort(desc),
    [last, prev] = logs,
    first = logs.findLast((w) => w.date.startsWith(day.slice(0, 7)))
  const [draft, set] = useState<Log>(),
    [target, setTarget] = useState(''),
    [goal, showGoal] = useState(false),
    [remove, del] = useState(false),
    [count, more] = useState(7)
  const [range, choose] = useState('1 mes'),
    [type, group] = useState('Individual')
  const length = (
    { '7 días': 7, '1 mes': 30, '3 meses': 90, '1 año': 365, Todo: 0 } as Record<string, number>
  )[range]
  const recent = logs.filter((w) => w.date >= add(day, -6)),
    age = last ? (+dateOf(day) - +dateOf(last.date)) / 86400000 : 0
  const points = aggregate(
    logs.filter((w) => !length || w.date >= add(day, 1 - length)),
    type,
  )
  const conflict = !!draft && logs.some((w) => w.date === draft.date && w.id !== draft.id)
  const existing = logs.some((w) => w.id === draft?.id)
  const create = () =>
    set(
      logs.find((w) => w.date === day) || {
        id: uid(),
        date: day,
        time: now(),
        kg: last?.kg ?? profile.legacyWeight ?? 0,
      },
    )
  const change = (v?: number) => {
    patch({ profile: { ...profile, target: v } }, v ? 'Objetivo actualizado' : 'Objetivo retirado')
    showGoal(false)
  }
  return (
    <>
      <Header title="Peso corporal">
        <button className="btn primary" onClick={create}>
          <Plus />
          {last?.date === day ? 'Actualizar hoy' : 'Registrar peso'}
        </button>
      </Header>
      <div className="split">
        <div className="stack">
          {last ? (
            <div className="panel stack">
              <div className="between wrap">
                <div>
                  <div className="kicker muted">
                    Último peso · {age === 0 ? 'Hoy' : age === 1 ? 'Ayer' : 'Hace ' + age + ' días'}
                  </div>
                  <b className="big-number">
                    {num(last.kg, 2)} <small>kg</small>
                  </b>
                </div>
                <label>
                  Vista
                  <select value={type} onChange={(e) => group(e.target.value)}>
                    {['Individual', 'Semanal', 'Mensual'].map((t) => (
                      <option key={t}>{t}</option>
                    ))}
                  </select>
                </label>
              </div>
              <Tabs items={['7 días', '1 mes', '3 meses', '1 año', 'Todo']} value={range} onChange={choose} />
              <Chart points={points} unit="kg" goal={profile.target} />
              <div className="pair rule">
                <span>
                  <small className="muted">Desde el anterior</small>
                  <h3>{prev ? delta(last.kg - prev.kg) : '—'}</h3>
                </span>
                <span>
                  <small className="muted">Desde el inicio del mes</small>
                  <h3>{first ? delta(last.kg - first.kg) : '—'}</h3>
                </span>
              </div>
            </div>
          ) : (
            <div className="panel">
              <Empty title="Registra tu primer peso">
                <p>Las mediciones sirven para calcular tu fuerza relativa.</p>
                <button className="btn dark" onClick={create}>
                  Primer pesaje
                </button>
              </Empty>
            </div>
          )}
          {last && (
            <section className="panel">
              <h2>Mediciones</h2>
              <div className="line-list">
                {logs.slice(0, count).map((w) => (
                  <button className="line-item" key={w.id} onClick={() => set(w)}>
                    <span>
                      <b>{num(w.kg, 2)} kg</b>
                      <small>
                        {fmt(w.date, { dateStyle: 'long' })} {w.time && '· ' + w.time}
                      </small>
                      {w.note && <small>{w.note}</small>}
                    </span>
                    <ChevronRight />
                  </button>
                ))}
              </div>
              {logs.length > count && (
                <button className="btn mt" onClick={() => more(count + 15)}>
                  Cargar más
                </button>
              )}
            </section>
          )}
        </div>
        <aside className="stack">
          <div className="panel stack">
            <div className="between">
              <h2>Objetivo</h2>
              <Target />
            </div>
            {profile.target && (
              <div>
                <div className="big-number">
                  {num(profile.target, 2)} <small>kg</small>
                </div>
                <p className="muted mt">
                  {last && profile.target !== last.kg
                    ? delta(profile.target - last.kg) + ' para llegar a la meta'
                    : last
                      ? 'Objetivo alcanzado'
                      : ''}{' '}
                  · {profile.goal}
                </p>
              </div>
            )}
            <button
              className="btn"
              onClick={() => {
                setTarget(String(profile.target ?? last?.kg ?? ''))
                showGoal(true)
              }}
            >
              <Pencil />
              {profile.target ? 'Cambiar' : 'Definir'} objetivo
            </button>
          </div>
          {!!logs.length && (
            <div className="panel stack">
              <h2>Resumen</h2>
              {[
                [
                  'Media de 7 días',
                  recent.length ? num(recent.reduce((s, x) => s + x.kg, 0) / recent.length, 2) + ' kg' : '—',
                ],
                ['Mínimo', num(Math.min(...logs.map((x) => x.kg)), 2) + ' kg'],
                ['Máximo', num(Math.max(...logs.map((x) => x.kg)), 2) + ' kg'],
                ['Registros', logs.length],
              ].map(([k, v]) => (
                <div className="between rule" key={k}>
                  <span>{k}</span>
                  <b>{v}</b>
                </div>
              ))}
            </div>
          )}
        </aside>
      </div>
      {goal && (
        <Modal title="Peso objetivo" onClose={() => showGoal(false)}>
          <form
            className="stack"
            onSubmit={(e) => {
              e.preventDefault()
              change(+target)
            }}
          >
            <label>
              Objetivo en kg
              <input
                type="number"
                step="any"
                min=".01"
                required
                value={target}
                onChange={(e) => setTarget(e.target.value)}
              />
            </label>
            <button className="btn primary">Guardar objetivo</button>
            {profile.target && (
              <button type="button" className="btn" onClick={() => change()}>
                Retirar objetivo
              </button>
            )}
          </form>
        </Modal>
      )}
      {draft && (
        <Modal title={existing ? 'Editar pesaje' : 'Registrar peso'} onClose={() => set(undefined)}>
          <form
            className="stack"
            onSubmit={(e) => {
              e.preventDefault()
              if (!conflict && draft.kg > 0) {
                patch({ weights: [draft, ...weights.filter((w) => w.id !== draft.id)] }, 'Peso registrado')
                set(undefined)
              }
            }}
          >
            <label>
              Peso en kg
              <input
                required
                type="number"
                inputMode="decimal"
                step="any"
                min=".01"
                value={draft.kg || ''}
                onFocus={(e) => e.target.select()}
                onChange={(e) => set({ ...draft, kg: +e.target.value })}
              />
            </label>
            {last || profile.legacyWeight ? (
              <button
                type="button"
                className="link"
                onClick={() => set({ ...draft, kg: last?.kg ?? profile.legacyWeight! })}
              >
                Usar {last ? 'último peso' : 'peso del perfil'} · {num(last?.kg ?? profile.legacyWeight!, 2)}{' '}
                kg
              </button>
            ) : null}
            <div className="pair">
              <label>
                Fecha
                <input
                  type="date"
                  required
                  max={day}
                  value={draft.date}
                  onChange={(e) => set({ ...draft, date: e.target.value })}
                />
              </label>
              <label>
                Hora
                <input
                  type="time"
                  value={draft.time || ''}
                  onChange={(e) => set({ ...draft, time: e.target.value })}
                />
              </label>
            </div>
            {conflict && (
              <p role="alert" className="error">
                Ya hay un pesaje en esa fecha. Elige otro día o edita el registro existente.
              </p>
            )}
            <label>
              Nota
              <textarea value={draft.note ?? ''} onChange={(e) => set({ ...draft, note: e.target.value })} />
            </label>
            <button className="btn primary" disabled={conflict}>
              Guardar peso
            </button>
            {existing && (
              <button type="button" className="btn" onClick={() => del(true)}>
                Eliminar pesaje
              </button>
            )}
          </form>
          {remove && (
            <Confirm
              title="Eliminar pesaje"
              label="Eliminar"
              danger
              onClose={() => del(false)}
              onConfirm={() => {
                patch({ weights: weights.filter((w) => w.id !== draft.id) }, 'Pesaje eliminado')
                set(undefined)
                del(false)
              }}
            >
              Se quitará la medición del {fmt(draft.date)}.
            </Confirm>
          )}
        </Modal>
      )}
    </>
  )
}
