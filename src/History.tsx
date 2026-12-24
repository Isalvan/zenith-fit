import { useState } from 'react'
import {
  ChevronRight,
  ChevronLeft,
  ShieldPlus,
  ShieldCheck,
  Pencil,
  Trash2,
  Merge,
  Clock3,
} from 'lucide-react'
import {
  type Props,
  type Workout,
  type Move,
  type Protection,
  type SetRow,
  minutes,
  desc,
  today,
  add,
  dateOf,
  fmt,
  weekday,
  num,
  volume,
  duration,
  same,
  uid,
  entries,
} from './model'
import { Confirm, Modal, Header, Empty, Tabs } from './ui'
import { photo, run } from './photos'
import './history.css'
type Access = { open: (w: Workout) => void; protect: (date: string) => void }
export function WorkoutRow({
  item: w,
  onClick,
  selected,
}: {
  item: Workout
  onClick: () => void
  selected?: boolean
}) {
  const secondary = w.cardio
    ? w.cardio.km
      ? num(w.cardio.km, 2) + ' km'
      : w.cardio.mode
    : num(volume(w), 0) + ' kg'
  return (
    <button className="line-item entry" onClick={onClick} aria-pressed={selected}>
      <img src={w.cardio ? run : photo(w.name)} alt="" />
      <span>
        <strong>{w.name}</strong>
        <small>
          {w.date === today() ? 'Hoy' : w.date === add(today(), -1) ? 'Ayer' : fmt(w.date)} · {duration(w)}{' '}
          min · {secondary}
        </small>
      </span>
      {selected != null ? (
        <span className={'tick ' + (selected ? 'chosen' : '')}>{selected ? '✓' : ''}</span>
      ) : (
        <ChevronRight />
      )}
    </button>
  )
}
export function Protect({ data, patch, initial, close }: Props & { initial: string; close: () => void }) {
  const make = (date: string): Protection =>
    data.protections.find((p) => p.date === date) ?? { id: uid(), date, reason: '' }
  const [item, set] = useState(() => make(initial)),
    [confirm, ask] = useState(false)
  const { date, reason, area, note } = item
  const exists = data.protections.some((p) => p.date === date)
  const other = data.protections.filter((p) => p.date !== date)
  return (
    <Modal title={exists ? 'Día protegido' : 'Proteger un día'} onClose={close}>
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault()
          patch(
            { protections: [...other, { ...item, area: reason === 'Lesión' ? area : undefined }] },
            'Protección guardada',
          )
          close()
        }}
      >
        <label>
          Fecha
          <input type="date" value={date} required onChange={(e) => set(make(e.target.value))} />
        </label>
        <label>
          Motivo
          <select required value={reason} onChange={(e) => set({ ...item, reason: e.target.value })}>
            <option value="">Elige un motivo</option>
            {['Lesión', 'Enfermedad', 'Vacaciones', 'Personal', 'Otro'].map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </label>
        {reason === 'Lesión' && (
          <label>
            Zona afectada (opcional)
            <input
              maxLength={100}
              value={area || ''}
              onChange={(e) => set({ ...item, area: e.target.value })}
            />
          </label>
        )}
        <label>
          Notas (opcional)
          <textarea
            maxLength={500}
            value={note || ''}
            onChange={(e) => set({ ...item, note: e.target.value })}
          />
        </label>
        <p className="small muted">
          {data.workouts.some((w) => w.date === date && !w.cardio)
            ? 'Ya entrenaste fuerza ese día. La sesión tiene prioridad.'
            : date > today()
              ? 'La protección se aplicará cuando llegue la fecha.'
              : 'Reduce la meta de racha de esa semana en un día. No añade una sesión.'}
        </p>
        <button className="btn primary">{exists ? 'Actualizar protección' : 'Guardar protección'}</button>
        {exists && (
          <button type="button" className="btn" onClick={() => ask(true)}>
            Quitar protección
          </button>
        )}
      </form>
      {confirm && (
        <Confirm
          title="Quitar protección"
          danger
          label="Quitar"
          onClose={() => ask(false)}
          onConfirm={() => {
            patch({ protections: other }, 'Protección eliminada')
            close()
          }}
        >
          Se recalculará la racha de la semana.
        </Confirm>
      )}
    </Modal>
  )
}
export function Session({
  data,
  patch,
  w,
  edit,
  close,
}: Props & { w: Workout; edit: (w: Workout) => void; close: () => void }) {
  const [del, ask] = useState(false)
  const c = w.cardio
  let prev = ''
  return (
    <Modal title={w.name} wide onClose={close}>
      <div className="stack">
        <div className="between wrap">
          <b>{fmt(w.date, { dateStyle: 'long' })}</b>
          <span className="row small">
            <Clock3 />
            {[w.start, w.end].filter(Boolean).join(' – ')} · {duration(w)} min
          </span>
        </div>
        {c ? (
          <div className="inset pair">
            {[
              [c.mode, 'Modalidad'],
              [c.km, 'km'],
              [c.kcal, 'kcal'],
              [c.bpm, 'lpm'],
              [c.steps, 'pasos'],
              [w.source, 'Origen'],
            ]
              .filter((a) => a[0] != null)
              .map(([v, u]) => (
                <div key={u}>
                  <small className="muted">{u}</small>
                  <h3>{typeof v === 'number' ? num(v, 2) : v}</h3>
                </div>
              ))}
          </div>
        ) : (
          <>
            <div className="inset between wrap">
              <h2>{num(volume(w))} kg</h2>
              <b>
                {w.moves.length} {w.moves.length === 1 ? 'ejercicio' : 'ejercicios'} ·{' '}
                {w.moves.flatMap((m) => m.sets).length}{' '}
                {w.moves.flatMap((m) => m.sets).length === 1 ? 'serie' : 'series'}
              </b>
            </div>
            {w.moves.map((m, i) => (
              <div key={i}>
                <h3>{m.exercise.name}</h3>
                <div className="set-line small muted">
                  <span>Serie</span>
                  <span>kg × reps</span>
                  <span>{data.profile.scale}</span>
                  <span>Hora</span>
                  <span>Desc.</span>
                </div>
                {m.sets.map((s, j) => {
                  const gap = s.time && prev ? (minutes(s.time) - minutes(prev) + 1440) % 1440 : null
                  if (s.time) prev = s.time
                  return entries(s).map((e, k) => (
                    <div className="set-line" key={j + '-' + k}>
                      <span>{k ? '↳ ' + k : j + 1 + ' ' + s.type}</span>
                      <b>
                        {e.kg == null ? '—' : num(e.kg, 2)} × {e.reps ?? '—'}
                      </b>
                      <span>{e.rpe == null ? '—' : data.profile.scale === 'RPE' ? e.rpe : 10 - e.rpe}</span>
                      <span>{!k && s.time?.slice(0, 5)}</span>
                      <span>{!k && gap != null ? gap + ' min' : ''}</span>
                    </div>
                  ))
                })}
              </div>
            ))}
            <small className="muted">W · Calentamiento　R · Efectiva　F · Fallo　↳ Reducción</small>
          </>
        )}
        {w.notes && <p className="inset preserve">{w.notes}</p>}
        <div className="row wrap end">
          <button className="btn" onClick={() => ask(true)}>
            <Trash2 /> Eliminar
          </button>
          <button
            className="btn dark"
            onClick={() => {
              close()
              edit(w)
            }}
          >
            <Pencil /> Editar sesión
          </button>
        </div>
      </div>
      {del && (
        <Confirm
          danger
          title="Eliminar sesión"
          label="Eliminar"
          onClose={() => ask(false)}
          onConfirm={() => {
            patch({ workouts: data.workouts.filter((x) => x.id !== w.id) }, 'Sesión eliminada')
            close()
          }}
        >
          Se eliminará «{w.name}» del historial y se actualizarán las estadísticas.
        </Confirm>
      )}
    </Modal>
  )
}
export function mergeMoves(pair: Workout[], omit: string[]) {
  const moves: Move[] = []
  pair.forEach((w, i) =>
    w.moves.forEach((m, j) => {
      const rows = m.sets
        .filter((_, k) => !omit.includes([i, j, k].join('-')))
        .map((s) => ({ ...s, id: uid() }))
      if (!rows.length) return
      const prev = moves.find((a) => same(a.exercise, m.exercise))
      if (prev) prev.sets.push(...rows)
      else moves.push({ ...m, sets: rows })
    }),
  )
  return moves
}
function MergeView({ data, patch, pair, close }: Props & { pair: Workout[]; close: () => void }) {
  const [a, b] = pair
  const [date, setDate] = useState(a.date),
    [hours, setHours] = useState(0),
    [notes, note] = useState([a.notes, b.notes].filter(Boolean).join('\n')),
    [omit, skip] = useState<string[]>([]),
    [remove, del] = useState(false),
    [confirm, ask] = useState(false),
    [name, rename] = useState(a.name === b.name ? a.name : a.name + ' + ' + b.name)
  const moves = mergeMoves(pair, omit)
  const save = () => {
    const result: Workout = {
      id: uid(),
      date,
      name: name.trim(),
      notes,
      start: pair[hours].start,
      end: pair[hours].end,
      moves,
      created: new Date().toISOString(),
      volume: volume({ moves }),
      source: 'Fusión',
    }
    patch(
      { workouts: [result, ...data.workouts.filter((w) => !remove || !pair.some((x) => x.id === w.id))] },
      'Sesiones fusionadas',
    )
    close()
  }
  return (
    <Modal title="Fusionar sesiones" wide onClose={close}>
      <div className="stack">
        <label>
          Nombre
          <input value={name} onChange={(e) => rename(e.target.value)} />
        </label>
        <div className="pair">
          <label>
            Fecha
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </label>
          <label>
            Usar horario de
            <select value={hours} onChange={(e) => setHours(+e.target.value)}>
              {pair.map((w, i) => (
                <option value={i} key={i}>
                  {i ? 'B' : 'A'} · {w.start} – {w.end}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="row wrap">
          {pair.map((w, i) => (
            <button className="btn" key={i} onClick={() => setDate(w.date)}>
              {i ? 'B' : 'A'} · {fmt(w.date)}
            </button>
          ))}
        </div>
        <div className="between">
          <b>Selección de series</b>
          <button className="link" onClick={() => skip([])}>
            Recalcular
          </button>
        </div>
        {pair.map((w, i) => (
          <details key={i}>
            <summary>
              {i ? 'B' : 'A'} · {w.name}
            </summary>
            {w.moves.map((m, j) => (
              <div className="mt" key={j}>
                <b>{m.exercise.name}</b>
                {m.sets.map((s: SetRow, k) => {
                  const key = [i, j, k].join('-')
                  return (
                    <label className="row merge-row" key={k}>
                      <input
                        type="checkbox"
                        checked={!omit.includes(key)}
                        onChange={(e) =>
                          skip(e.target.checked ? omit.filter((x) => x !== key) : [...omit, key])
                        }
                      />
                      {k + 1} {s.type} ·{' '}
                      {entries(s)
                        .map((v) => (v.kg ?? '—') + ' kg × ' + (v.reps ?? '—'))
                        .join(' / ')}
                    </label>
                  )
                })}
              </div>
            ))}
          </details>
        ))}
        <div className="inset">
          <b>Resultado · {num(volume({ moves }))} kg</b>
          {moves.map((m, i) => (
            <p key={i}>
              {m.exercise.name} · {m.sets.length} series
            </p>
          ))}
          {!moves.length && <p className="error">Selecciona al menos un ejercicio con series.</p>}
        </div>
        <label>
          Notas combinadas
          <textarea value={notes} onChange={(e) => note(e.target.value)} />
        </label>
        <label className="row">
          <input type="checkbox" checked={remove} onChange={(e) => del(e.target.checked)} />
          Eliminar las dos sesiones originales
        </label>
        <button
          disabled={!name.trim() || !date || !moves.length}
          className="btn primary"
          onClick={() => (remove ? ask(true) : save())}
        >
          Guardar fusión
        </button>
      </div>
      {confirm && (
        <Confirm
          danger
          title="Eliminar originales"
          label="Fusionar y eliminar"
          onClose={() => ask(false)}
          onConfirm={save}
        >
          Solo quedará el resultado de la fusión.
        </Confirm>
      )}
    </Modal>
  )
}
export function History(props: Props & Access) {
  const { data, open, protect } = props
  const [tab, setTab] = useState('Lista'),
    [limit, more] = useState(10),
    [selection, select] = useState<string[] | null>(null),
    [merging, merge] = useState(false),
    [date, setDate] = useState(today()),
    [filter, setFilter] = useState('Todas')
  const calendar = tab === 'Calendario',
    first = date.slice(0, 7) + '-01'
  const change = (n: number) => {
    const d = dateOf(first)
    d.setUTCMonth(d.getUTCMonth() + n)
    setDate(d.toISOString().slice(0, 10))
  }
  const pair = (selection || []).flatMap((id) => data.workouts.filter((w) => w.id === id))
  const items = [...data.workouts, ...data.protections]
    .filter((w) =>
      calendar
        ? w.date === date
        : selection
          ? 'moves' in w && !w.cardio
          : filter === 'Todas' ||
            (filter === 'Protecciones'
              ? !('moves' in w)
              : 'moves' in w && (filter === 'Cardio') === !!w.cardio),
    )
    .sort(desc)
  return (
    <>
      <Header title="Historial">
        <button className="btn" onClick={() => protect(calendar ? date : today())}>
          <ShieldPlus /> Proteger día
        </button>
        <button
          className="btn dark"
          onClick={() => {
            select(selection ? null : [])
            setTab('Lista')
          }}
        >
          <Merge />
          {selection ? 'Cancelar fusión' : 'Fusionar'}
        </button>
      </Header>
      <div className="split">
        <div className="panel">
          {!selection ? (
            <div className="between wrap history-tools">
              <Tabs value={tab} onChange={setTab} items={['Lista', 'Calendario']} />
              {!calendar && (
                <select
                  aria-label="Tipo de actividad"
                  value={filter}
                  onChange={(e) => setFilter(e.target.value)}
                >
                  {['Todas', 'Fuerza', 'Cardio', 'Protecciones'].map((s) => (
                    <option key={s}>{s}</option>
                  ))}
                </select>
              )}
            </div>
          ) : (
            <div className="between wrap inset">
              <b>Elige dos sesiones de fuerza</b>
              <button className="btn dark" disabled={pair.length !== 2} onClick={() => merge(true)}>
                Revisar ({pair.length}/2)
              </button>
            </div>
          )}
          {calendar && (
            <>
              <div className="between">
                <button className="icon" aria-label="Mes anterior" onClick={() => change(-1)}>
                  <ChevronLeft />
                </button>
                <h2>{fmt(first, { month: 'long', year: 'numeric' })}</h2>
                <button className="icon" aria-label="Mes siguiente" onClick={() => change(1)}>
                  <ChevronRight />
                </button>
              </div>
              <div className="calendar">
                {['L', 'M', 'X', 'J', 'V', 'S', 'D'].map((d) => (
                  <span key={d}>{d}</span>
                ))}
                {Array.from({ length: 42 }, (_, i) => add(first, i - weekday(first))).map((d) => (
                  <button
                    key={d}
                    aria-label={fmt(d)}
                    className={d === date ? 'picked' : d.slice(0, 7) !== date.slice(0, 7) ? 'muted' : ''}
                    onClick={() => setDate(d)}
                  >
                    {Number(d.slice(-2))}
                    <span>
                      {data.workouts
                        .filter((w) => w.date === d)
                        .slice(0, 3)
                        .map((w) => (
                          <i key={w.id} className={w.cardio ? 'aero' : ''} />
                        ))}
                      {data.protections.some((p) => p.date === d) && <i className="safe" />}
                    </span>
                  </button>
                ))}
              </div>
              <p className="small muted">Naranja · Fuerza　Azul · Cardio　Verde · Protección</p>
              <h3 className="mt">{fmt(date, { dateStyle: 'long' })}</h3>
            </>
          )}
          <div className="line-list">
            {items.slice(0, calendar ? items.length : limit).map((w) =>
              'moves' in w ? (
                <WorkoutRow
                  key={w.id}
                  item={w}
                  selected={selection?.includes(w.id)}
                  onClick={() =>
                    !selection
                      ? open(w)
                      : selection.includes(w.id)
                        ? select(selection.filter((x) => x !== w.id))
                        : selection.length < 2
                          ? select([...selection, w.id])
                          : props.toast('Ya has seleccionado dos sesiones')
                  }
                />
              ) : (
                <button className="line-item" key={w.id} onClick={() => protect(w.date)}>
                  <ShieldCheck />
                  <span>
                    {w.reason}
                    <small>{fmt(w.date)} · Día protegido</small>
                  </span>
                  <ChevronRight />
                </button>
              ),
            )}
          </div>
          {!items.length && <Empty title="Sin registros" />}
          {!calendar && items.length > limit && (
            <button className="btn mt" onClick={() => more(limit + 10)}>
              Cargar más
            </button>
          )}
        </div>
        <aside className="stack">
          <div className="panel stack">
            <h2>Actividad mensual</h2>
            <b>{fmt(calendar ? date : today(), { month: 'long', year: 'numeric' })}</b>
            {['Fuerza', 'Cardio'].map((m, i) => (
              <div className="between rule" key={m}>
                <span>{m}</span>
                <h2>
                  {
                    data.workouts.filter(
                      (w) => w.date.startsWith((calendar ? date : today()).slice(0, 7)) && !!w.cardio === !!i,
                    ).length
                  }
                </h2>
              </div>
            ))}
            <button className="btn" onClick={() => props.go('monthly')}>
              Resúmenes mensuales <ChevronRight />
            </button>
          </div>
        </aside>
      </div>
      {merging && pair.length === 2 && (
        <MergeView
          {...props}
          pair={pair}
          close={() => {
            merge(false)
            select(null)
          }}
        />
      )}
    </>
  )
}
