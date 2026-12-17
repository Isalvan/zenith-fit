import { useRestAlarm } from './api/push'
import { mode } from './repository'
import { GuideTrigger } from './ExerciseGuide'
import { type KeyboardEvent, useEffect, useMemo, useRef, useState } from 'react'
import {
  Calculator,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Copy,
  CornerDownRight,
  EyeOff,
  History,
  Minus,
  Plus,
  Repeat,
  Settings2,
  Timer,
  Trash2,
  TrendingUp,
  Trophy,
  X,
} from 'lucide-react'
import {
  type Entry,
  type Exercise,
  type Kind,
  type LogProps,
  type Move,
  type SetRow,
  type Workout,
  duration,
  fmt,
  minutes,
  modes,
  now,
  num,
  rm,
  today,
  uid,
  volume,
} from './model'
import { Confirm, Empty, Header, Modal, Tabs } from './ui'
import { Picker } from './library'
import { catalog } from './catalog'
import {
  type CardioForm,
  blankSet,
  bestFor,
  cardioErrors,
  cardioRules,
  clampRest,
  clock,
  doneCount,
  dropErrors,
  endTime,
  eq,
  firstWorkKg,
  fromCardio,
  isRecord,
  lastFor,
  merge3,
  normalize,
  pace,
  parseNum,
  pending,
  plates,
  progression,
  referenceSet,
  restFor,
  setLabel,
  toCardio,
  warmups,
} from './log-core'
import './log-styles.css'

const I = { size: 19, strokeWidth: 1.9, 'aria-hidden': true } as const
const kinds: { k: Kind; label: string; short: string }[] = [
  { k: 'R', label: 'Efectiva', short: '' },
  { k: 'F', label: 'Fallo', short: 'F' },
  { k: 'W', label: 'Calentamiento', short: 'W' },
]
const show = (n?: number) => (n == null ? '' : String(n).replace('.', ','))

function nav(e: KeyboardEvent<HTMLInputElement>) {
  if (e.key !== 'Enter') return
  e.preventDefault()
  const root = e.currentTarget.closest('.lg-root')
  const list = root ? [...root.querySelectorAll<HTMLInputElement>('input[data-nav]')] : []
  const next = list[list.indexOf(e.currentTarget) + 1]
  if (next) next.focus()
  else e.currentTarget.blur()
}

function NumField({
  value,
  onValue,
  label,
  placeholder,
  decimal = true,
  max,
  cell,
  className = '',
  invalid,
}: {
  value?: number
  onValue: (v: number | undefined) => void
  label: string
  placeholder?: string
  decimal?: boolean
  max?: number
  cell?: string
  className?: string
  invalid?: boolean
}) {
  const [text, setText] = useState(show(value))
  useEffect(() => {
    const p = parseNum(text)
    if (p !== value && !(p == null && value == null)) setText(show(value))
  }, [value])
  return (
    <input
      className={'lg-num ' + className}
      aria-label={label}
      aria-invalid={invalid || undefined}
      inputMode={decimal ? 'decimal' : 'numeric'}
      enterKeyHint="next"
      autoComplete="off"
      placeholder={placeholder}
      value={text}
      data-nav=""
      data-cell={cell}
      onFocus={(e) => e.currentTarget.select()}
      onKeyDown={nav}
      onChange={(e) => {
        const t = e.target.value
        const p = parseNum(t)
        if ((decimal || /^\d*$/.test(t)) && p !== null && (p === undefined || max == null || p <= max)) {
          setText(t)
          onValue(p)
        }
      }}
    />
  )
}

type Dialog =
  | { k: 'jump' }
  | { k: 'finish' }
  | { k: 'discard' }
  | { k: 'leave' }
  | { k: 'session' }
  | { k: 'remove'; i: number }
  | { k: 'reuse'; i: number }
  | { k: 'tools'; i: number }
interface RestState {
  end: number
  total: number
  hidden: boolean
  label: string
}

/* =================== FUERZA =================== */
export function Strength(props: LogProps) {
  const { data, patch, toast, initial, editing, save, leave, discard } = props
  const [w, setW] = useState<Workout>(initial)
  const [view, setView] = useState('Paso a paso')
  const [cur, setCur] = useState(() =>
    Math.max(
      0,
      initial.moves.findIndex((m) => m.sets.some((s) => !s.done)),
    ),
  )
  const [dialog, setDialog] = useState<Dialog | null>(null)
  const [picking, setPicking] = useState(false)
  const [open, setOpen] = useState<string | null>(null)
  const [records, setRecords] = useState<string[]>([])
  const [rest, setRest] = useState<RestState | null>(null)
  useRestAlarm(rest, data.profile.notifyRest, mode === 'api')
  const [tick, setTick] = useState(Date.now())
  const [errors, setErrors] = useState<string[]>([])
  const library = useMemo(() => [...catalog, ...data.custom], [data.custom])
  const scale = data.profile.scale
  const wRef = useRef(w)
  wRef.current = w
  const saved = useRef<Workout>(initial)
  const closed = useRef(false)

  const flush = () => {
    if (editing || closed.current || wRef.current === saved.current) return
    saved.current = wRef.current
    patch({ draft: wRef.current })
  }
  useEffect(() => {
    if (editing) return
    const t = setTimeout(flush, 160)
    return () => clearTimeout(t)
  }, [w])
  useEffect(() => {
    const vis = () => {
      if (document.visibilityState === 'hidden') flush()
    }
    document.addEventListener('visibilitychange', vis)
    return () => {
      document.removeEventListener('visibilitychange', vis)
      flush()
    }
  }, [])
  useEffect(() => {
    const t = setInterval(() => setTick(Date.now()), rest ? 500 : 30000)
    return () => clearInterval(t)
  }, [!!rest])
  useEffect(() => {
    if (rest && tick >= rest.end) {
      setRest(null)
      if (data.profile.notifyRest) toast('Descanso terminado.')
    }
  }, [tick])
  useEffect(() => {
    if (cur >= w.moves.length && w.moves.length) setCur(w.moves.length - 1)
  }, [w.moves.length])

  const jumpTo = (index: number) => {
    setCur(index)
    requestAnimationFrame(() => {
      const current = document.getElementById('lg-move-' + index)
      if (current && current.getBoundingClientRect().top < 0) current.scrollIntoView({ block: 'start' })
    })
  }
  const edit = (fn: (w: Workout) => Workout) => setW(fn)
  const setMove = (i: number, fn: (m: Move) => Move) =>
    edit((x) => ({ ...x, moves: x.moves.map((m, j) => (j === i ? fn(m) : m)) }))
  const setSet = (i: number, si: number, fn: (s: SetRow) => SetRow) =>
    setMove(i, (m) => ({ ...m, sets: m.sets.map((s, j) => (j === si ? fn(s) : s)) }))
  const focusCell = (c: string) =>
    setTimeout(() => document.querySelector<HTMLInputElement>(`.lg-root [data-cell="${c}"]`)?.focus(), 30)
  const startRest = (seconds: number, label: string) =>
    setRest({ end: Date.now() + seconds * 1000, total: seconds, hidden: rest?.hidden ?? false, label })

  const history = (m: Move) => ({
    prev: lastFor(data.workouts, m.exercise, w.id),
    best: bestFor(data.workouts, m.exercise, w.id),
  })

  function complete(i: number, si: number) {
    const m = w.moves[i],
      s = m.sets[si]
    if (s.done) {
      setSet(i, si, (x) => ({ ...x, done: false }))
      setRecords((r) => r.filter((id) => id !== s.id))
      return
    }
    const { prev, best } = history(m)
    const next: SetRow = { ...s }
    if (next.kg == null || next.reps == null) {
      const t = s.target && (s.target.kg != null || s.target.reps != null) ? s.target : prev?.move.sets[si]
      if (t) {
        next.kg ??= t.kg
        next.reps ??= t.reps
      }
    }
    if (next.reps == null) {
      toast('Indica las repeticiones para completar la serie.')
      focusCell(`${i}-${si}-reps`)
      return
    }
    next.done = true
    next.time = next.time || now()
    const moved = { ...m, sets: m.sets.map((x, j) => (j === si ? next : x)) }
    setMove(i, () => moved)
    startRest(restFor(m, next, library), `${m.exercise.name} · serie ${si + 1}`)
    if (isRecord(next, si, moved, best)) {
      setRecords((r) => [...r, s.id])
      toast(
        `Nueva marca en ${m.exercise.name}: ${num(Math.max(...[next, ...(next.drops || [])].map(rm)))} kg de máximo estimado.`,
      )
    }
    const nextSet = moved.sets.findIndex((x, j) => j > si && !x.done)
    if (window.matchMedia('(pointer: coarse)').matches) {
      // Un toque confirma la serie sin volver a abrir el teclado en mitad del descanso.
      requestAnimationFrame(() => {
        const card = document.getElementById('lg-move-' + i)
        const target = nextSet < 0 ? card?.querySelector('.lg-foot') : card?.querySelector('[data-current]')
        if (!card || !target) return
        const dock =
          document.querySelector('.lg-rest, .lg-restpill')?.getBoundingClientRect().top ?? innerHeight
        const bottom = card.querySelector('.lg-foot')?.getBoundingClientRect().bottom ?? 0
        const fits = bottom - card.getBoundingClientRect().top < dock - 20
        const extra = (fits ? bottom : target.getBoundingClientRect().bottom) - dock + 12
        if (extra > 0) window.scrollBy(0, extra)
      })
    } else if (nextSet >= 0) focusCell(`${i}-${nextSet}-kg`)
  }
  function addMove(e: Exercise) {
    const lib = library.find((x) => x.id === e.id) ?? e
    edit((x) => ({
      ...x,
      moves: [...x.moves, { exercise: lib, sets: [blankSet(), blankSet(), blankSet()] }],
    }))
    setCur(w.moves.length)
    setPicking(false)
    setView((v) => (v === 'Resumen' ? 'Paso a paso' : v))
  }
  function moveTo(i: number, d: number) {
    const j = i + d
    if (j < 0 || j >= w.moves.length) return
    edit((x) => {
      const ms = [...x.moves]
      ;[ms[i], ms[j]] = [ms[j], ms[i]]
      return { ...x, moves: ms }
    })
    if (cur === i) setCur(j)
  }
  function reuse(i: number) {
    const prev = history(w.moves[i]).prev
    if (!prev) return
    setMove(i, (m) => {
      const n = Math.max(m.sets.length, prev.move.sets.length)
      return {
        ...m,
        sets: Array.from({ length: n }, (_, k) => {
          const own = m.sets[k],
            p = prev.move.sets[k]
          if (!p) return own
          const drops = p.drops?.map((d) => ({ kg: d.kg, reps: d.reps, rpe: d.rpe }))
          return {
            id: own?.id ?? uid(),
            type: p.type,
            kg: p.kg,
            reps: p.reps,
            rpe: p.rpe,
            ...(own?.target ? { target: own.target } : {}),
            ...(drops?.length ? { drops } : {}),
          }
        }),
      }
    })
    setDialog(null)
    toast('Valores de la sesión anterior aplicados.')
  }
  function tryReuse(i: number) {
    if (w.moves[i].sets.some((s) => s.kg != null || s.reps != null || s.rpe != null))
      setDialog({ k: 'reuse', i })
    else reuse(i)
  }
  function requestLeave() {
    if (editing) {
      if (eq(w, initial)) leave()
      else setDialog({ k: 'leave' })
      return
    }
    flush()
    leave()
  }
  function finish() {
    const errs = dropErrors(w)
    const norm = normalize(w, now())
    if (!norm.moves.length) errs.push('Añade al menos un ejercicio con una serie registrada.')
    setErrors(errs)
    if (errs.length) return
    const remote = data.workouts.find((x) => x.id === w.id)
    const { workout, conflicts } = merge3(initial, norm, remote)
    saved.current = w
    setDialog(null)
    save(editing ? { ...workout, updated: new Date().toISOString() } : workout, conflicts)
  }

  const total = w.moves.reduce((n, m) => n + m.sets.length, 0),
    done = doneCount(w)
  const elapsed =
    !editing && w.date === today() && w.start
      ? (minutes(now()) - minutes(w.start) + 1440) % 1440
      : duration(w)
  void tick
  const visible = view === 'Todos' ? w.moves.map((_, i) => i) : [cur]

  return (
    <div className="lg-root lg-strength">
      <Header
        title={w.name || 'Entrenamiento'}
        eyebrow={
          editing
            ? `Editar sesión · ${fmt(w.date, { day: 'numeric', month: 'long' })}`
            : `Fuerza · ${fmt(w.date, { weekday: 'long', day: 'numeric', month: 'long' })}`
        }
        back={requestLeave}
      >
        <button aria-label="Sesión" className="btn lg-session" onClick={() => setDialog({ k: 'session' })}>
          <Settings2 {...I} />
          <span>Sesión</span>
        </button>
        <button className="btn lg-discard" onClick={() => setDialog({ k: 'discard' })}>
          <Trash2 {...I} />
          {editing ? 'Descartar cambios' : 'Descartar'}
        </button>
        <button
          className="btn primary"
          onClick={() => {
            setErrors([])
            setDialog({ k: 'finish' })
          }}
        >
          <Check {...I} />
          {editing ? 'Guardar' : 'Finalizar'}
        </button>
      </Header>

      <div className="lg-stats" role="group" aria-label="Progreso de la sesión">
        <div>
          <span className="kicker">Tiempo</span>
          <b>{elapsed} min</b>
        </div>
        <div>
          <span className="kicker">Series</span>
          <b>
            {done}/{total}
          </b>
        </div>
        <div>
          <span className="kicker">Volumen</span>
          <b>{num(volume(w), 0)} kg</b>
        </div>
        <div>
          <span className="kicker">Inicio</span>
          <b>{w.start || '—'}</b>
        </div>
        <div className="lg-bar" aria-hidden>
          <i style={{ width: total ? `${(done / total) * 100}%` : 0 }} />
        </div>
      </div>

      {!w.moves.length ? (
        <div className="panel">
          <Empty title="Aún no hay ejercicios">
            <p className="muted">Añade el primero para empezar a registrar series.</p>
            <div className="row mt">
              <button className="btn primary" onClick={() => setPicking(true)}>
                <Plus {...I} />
                Añadir ejercicio
              </button>
            </div>
          </Empty>
        </div>
      ) : (
        <div className="lg-layout">
          <aside className="lg-aside" aria-label="Ejercicios">
            <div className="lg-aside-head between">
              <span className="kicker">Orden</span>
              <span className="small muted">{w.moves.length} ejercicios</span>
            </div>
            <ol className="lg-list">
              {w.moves.map((m, i) => {
                const d = m.sets.filter((s) => s.done).length
                const full = d === m.sets.length && d > 0
                return (
                  <li key={m.exercise.id + i}>
                    <button
                      className="lg-item"
                      aria-current={view !== 'Todos' && i === cur ? 'step' : undefined}
                      data-done={full || undefined}
                      onClick={() => {
                        setCur(i)
                        if (view === 'Resumen') setView('Paso a paso')
                        if (view === 'Todos')
                          document
                            .getElementById(`lg-move-${i}`)
                            ?.scrollIntoView({ behavior: 'smooth', block: 'start' })
                      }}
                    >
                      <span className="lg-idx">{full ? <Check {...I} /> : i + 1}</span>
                      <span className="lg-item-name">
                        {m.exercise.name}
                        <small>
                          {d}/{m.sets.length} series · {m.exercise.muscle}
                        </small>
                      </span>
                    </button>
                  </li>
                )
              })}
            </ol>
            <button className="btn lg-add" onClick={() => setPicking(true)}>
              <Plus {...I} />
              Añadir ejercicio
            </button>
            <label className="lg-aside-notes">
              <span className="kicker">Notas de la sesión</span>
              <textarea
                rows={4}
                value={w.notes}
                placeholder="Sensaciones, molestias, material…"
                onChange={(e) => edit((x) => ({ ...x, notes: e.target.value }))}
              />
            </label>
          </aside>

          <section className="lg-main">
            <div className="lg-views">
              <Tabs items={['Paso a paso', 'Todos', 'Resumen']} value={view} onChange={setView} />
              <button className="icon lg-plus" aria-label="Añadir ejercicio" onClick={() => setPicking(true)}>
                <Plus {...I} />
              </button>
            </div>
            {view === 'Resumen' ? (
              <Summary
                w={w}
                records={records}
                scale={scale}
                onOpen={(i) => {
                  setCur(i)
                  setView('Paso a paso')
                }}
                onNotes={(n) => edit((x) => ({ ...x, notes: n }))}
              />
            ) : (
              visible.map((i) => {
                const m = w.moves[i]
                if (!m) return null
                const h = history(m)
                return (
                  <MoveCard
                    key={m.exercise.id + i}
                    i={i}
                    m={m}
                    count={w.moves.length}
                    prev={h.prev}
                    best={h.best?.rm}
                    scale={scale}
                    open={open}
                    records={records}
                    library={library}
                    step={view === 'Paso a paso'}
                    jump={() => setDialog({ k: 'jump' })}
                    onOpen={setOpen}
                    setSet={(si, fn) => setSet(i, si, fn)}
                    setMove={(fn) => setMove(i, fn)}
                    complete={(si) => complete(i, si)}
                    onUp={() => moveTo(i, -1)}
                    onDown={() => moveTo(i, 1)}
                    onRemove={() => setDialog({ k: 'remove', i })}
                    onReuse={() => tryReuse(i)}
                    onTools={() => setDialog({ k: 'tools', i })}
                    onPrev={() => jumpTo(Math.max(0, i - 1))}
                    onNext={() => jumpTo(Math.min(w.moves.length - 1, i + 1))}
                    onFinish={() => {
                      setErrors([])
                      setDialog({ k: 'finish' })
                    }}
                  />
                )
              })
            )}
          </section>
        </div>
      )}

      {rest && (
        <RestBar
          rest={rest}
          now={tick}
          onAdd={(d) =>
            setRest(
              (r) =>
                r && { ...r, end: Math.max(Date.now(), r.end + d * 1000), total: clampRest(r.total + d) },
            )
          }
          onHide={() => setRest((r) => r && { ...r, hidden: !r.hidden })}
          onStop={() => setRest(null)}
        />
      )}

      {dialog?.k === 'jump' && (
        <Modal title="Ejercicios" onClose={() => setDialog(null)}>
          <div className="line-list">
            {w.moves.map((m, i) => (
              <button
                key={i}
                className="line-item"
                onClick={() => {
                  setCur(i)
                  setView('Paso a paso')
                  setDialog(null)
                  window.scrollTo(0, 0)
                }}
              >
                <b>
                  {i + 1} · {m.exercise.name}
                </b>
                <span>
                  {m.sets.filter((s) => s.done).length}/{m.sets.length}
                </span>
              </button>
            ))}
          </div>
          <button
            className="btn mt"
            onClick={() => {
              setDialog(null)
              setPicking(true)
            }}
          >
            <Plus {...I} /> Añadir ejercicio
          </button>
        </Modal>
      )}
      {picking && (
        <Picker
          {...props}
          onPick={addMove}
          onClose={() => setPicking(false)}
          exclude={w.moves.map((m) => m.exercise.id)}
        />
      )}
      {dialog?.k === 'discard' && (
        <Confirm
          danger
          title={editing ? 'Descartar cambios' : 'Descartar sesión'}
          label="Descartar"
          onClose={() => setDialog(null)}
          onConfirm={() => {
            closed.current = true
            setDialog(null)
            discard()
          }}
        >
          <p>
            {editing
              ? 'Se perderán los cambios hechos en esta sesión. El registro guardado no se modifica.'
              : 'Se eliminará el entrenamiento en curso con todas sus series. No se puede deshacer.'}
          </p>
        </Confirm>
      )}
      {dialog?.k === 'leave' && (
        <Confirm
          danger
          title="Salir sin guardar"
          label="Salir"
          onClose={() => setDialog(null)}
          onConfirm={() => {
            closed.current = true
            setDialog(null)
            leave()
          }}
        >
          <p>Tienes cambios sin guardar en esta sesión.</p>
        </Confirm>
      )}
      {dialog?.k === 'remove' && w.moves[dialog.i] && (
        <Confirm
          danger
          title="Quitar ejercicio"
          label="Quitar"
          onClose={() => setDialog(null)}
          onConfirm={() => {
            const i = dialog.i
            edit((x) => ({ ...x, moves: x.moves.filter((_, j) => j !== i) }))
            if (cur >= i && cur > 0) setCur(cur - 1)
            setDialog(null)
          }}
        >
          <p>
            Se quitará <b>{w.moves[dialog.i].exercise.name}</b> y sus {w.moves[dialog.i].sets.length} series
            de esta sesión.
          </p>
        </Confirm>
      )}
      {dialog?.k === 'reuse' && (
        <Confirm
          title="Reemplazar valores"
          label="Reemplazar"
          onClose={() => setDialog(null)}
          onConfirm={() => reuse(dialog.i)}
        >
          <p>Ya hay valores en este ejercicio. Se sustituirán por los de la sesión anterior.</p>
        </Confirm>
      )}
      {dialog?.k === 'session' && (
        <Modal title="Datos de la sesión" onClose={() => setDialog(null)}>
          <div className="stack">
            <label>
              Nombre
              <input
                value={w.name}
                maxLength={80}
                onChange={(e) => edit((x) => ({ ...x, name: e.target.value }))}
              />
            </label>
            <div className="lg-grid2">
              <label>
                Fecha
                <input
                  type="date"
                  value={w.date}
                  max={today()}
                  onChange={(e) => e.target.value && edit((x) => ({ ...x, date: e.target.value }))}
                />
              </label>
              <label>
                Entrada
                <input
                  type="time"
                  value={w.start}
                  onChange={(e) => edit((x) => ({ ...x, start: e.target.value }))}
                />
              </label>
              <label>
                Salida
                <input
                  type="time"
                  value={w.end}
                  onChange={(e) => edit((x) => ({ ...x, end: e.target.value }))}
                />
              </label>
            </div>
            <label>
              Notas
              <textarea
                rows={4}
                value={w.notes}
                onChange={(e) => edit((x) => ({ ...x, notes: e.target.value }))}
              />
            </label>
            {!w.end && <p className="small muted">La salida se completa al finalizar si la dejas vacía.</p>}
            <div className="between wrap">
              <button className="btn" onClick={() => setDialog({ k: 'discard' })}>
                Descartar
              </button>
              <button className="btn dark" onClick={() => setDialog(null)}>
                Hecho
              </button>
            </div>
          </div>
        </Modal>
      )}
      {dialog?.k === 'tools' && w.moves[dialog.i] && (
        <Tools
          m={w.moves[dialog.i]}
          prev={history(w.moves[dialog.i]).prev?.move}
          onClose={() => setDialog(null)}
          onApply={(fn, msg) => {
            setMove(dialog.i, fn)
            setDialog(null)
            toast(msg)
          }}
        />
      )}
      {dialog?.k === 'finish' && (
        <Modal
          title={editing ? 'Guardar cambios' : 'Finalizar entrenamiento'}
          onClose={() => setDialog(null)}
        >
          <div className="stack">
            <dl className="lg-sum">
              <div>
                <dt>Ejercicios</dt>
                <dd>{w.moves.length}</dd>
              </div>
              <div>
                <dt>Series hechas</dt>
                <dd>
                  {done}/{total}
                </dd>
              </div>
              <div>
                <dt>Volumen</dt>
                <dd>{num(volume(normalize(w)), 0)} kg</dd>
              </div>
              <div>
                <dt>Duración</dt>
                <dd>{elapsed} min</dd>
              </div>
            </dl>
            {pending(w) > 0 && (
              <p className="small muted">
                Quedan {pending(w)} series sin marcar. Las que no tengan peso ni repeticiones no se guardarán.
              </p>
            )}
            {records.length > 0 && (
              <p className="small lg-pr-note">
                <Trophy {...I} />
                {records.length} {records.length === 1 ? 'marca nueva' : 'marcas nuevas'} en esta sesión.
              </p>
            )}
            {errors.length > 0 && (
              <div className="error" role="alert">
                <b>Revisa antes de guardar</b>
                <ul>
                  {errors.map((e) => (
                    <li key={e}>{e}</li>
                  ))}
                </ul>
              </div>
            )}
            <div className="row end wrap">
              <button className="btn" onClick={() => setDialog(null)}>
                Seguir entrenando
              </button>
              <button className="btn primary" onClick={finish}>
                <Check {...I} />
                {editing ? 'Guardar cambios' : 'Guardar sesión'}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  )
}

function MoveCard(p: {
  jump: () => void
  i: number
  m: Move
  count: number
  prev?: { workout: Workout; move: Move }
  best?: number
  scale: 'RPE' | 'RIR'
  open: string | null
  records: string[]
  library: Exercise[]
  step: boolean
  onOpen: (id: string | null) => void
  setSet: (si: number, fn: (s: SetRow) => SetRow) => void
  setMove: (fn: (m: Move) => Move) => void
  complete: (si: number) => void
  onUp: () => void
  onDown: () => void
  onRemove: () => void
  onReuse: () => void
  onTools: () => void
  onPrev: () => void
  onNext: () => void
  onFinish: () => void
}) {
  const { i, m, prev, scale } = p
  const curSet = m.sets.findIndex((s) => !s.done)
  const allDone = m.sets.length > 0 && curSet < 0
  const restS = restFor(m, { type: 'R' }, p.library)
  const swap = (alt: Exercise) =>
    p.setMove((x) => ({
      ...x,
      exercise: alt,
      alternatives: [x.exercise, ...(x.alternatives || []).filter((a) => a.id !== alt.id)],
    }))
  const describe = (e: Entry) =>
    [
      num(e.kg ?? 0, 2) + ' × ' + (e.reps ?? '—'),
      e.rpe == null ? '' : scale + ' ' + num(scale === 'RIR' ? 10 - e.rpe : e.rpe),
    ]
      .filter(Boolean)
      .join(' · ')
  const effLabel = scale === 'RPE' ? 'RPE' : 'RIR'
  const eff = (e: Entry) => (e.rpe == null ? undefined : scale === 'RPE' ? e.rpe : 10 - e.rpe)
  const toRpe = (v: number | undefined) => (v == null ? undefined : scale === 'RPE' ? v : 10 - v)
  const setReps = (si: number, v: number | undefined, last: boolean) =>
    p.setSet(si, (s) => ({ ...s, reps: v, ...(last && v != null && !s.time ? { time: now() } : {}) }))
  return (
    <article className="lg-move panel" id={`lg-move-${i}`} aria-labelledby={`lg-move-t-${i}`}>
      <header className="lg-move-head">
        <div>
          <span className="kicker lg-desktop">
            Ejercicio {i + 1} de {p.count} · {m.exercise.muscle} · {m.exercise.equipment}
          </span>
          <button className="lg-jump kicker" onClick={p.jump}>
            Ejercicio {i + 1} / {p.count} <ChevronDown {...I} />
          </button>
          <h2 id={`lg-move-t-${i}`}>{m.exercise.name}</h2>
        </div>
        <div className="row lg-move-tools">
          <GuideTrigger compact ex={m.exercise} />
          <button className="icon" onClick={p.onUp} disabled={i === 0} aria-label="Subir ejercicio">
            <ChevronUp {...I} />
          </button>
          <button
            className="icon"
            onClick={p.onDown}
            disabled={i === p.count - 1}
            aria-label="Bajar ejercicio"
          >
            <ChevronDown {...I} />
          </button>
          <button className="icon" onClick={p.onRemove} aria-label="Quitar ejercicio">
            <Trash2 {...I} />
          </button>
        </div>
      </header>
      {!!m.alternatives?.length && (
        <div className="lg-alts" role="group" aria-label="Opciones previstas">
          <span className="small muted">
            <Repeat {...I} />
            Cambiar por
          </span>
          {m.alternatives.map((a) => (
            <button key={a.id} className="lg-chip" onClick={() => swap(a)}>
              {a.name}
            </button>
          ))}
        </div>
      )}
      <div className="lg-ref">
        <div>
          <History {...I} />
          <span>
            <b>Anterior</b>
            {prev ? (
              <>
                {' '}
                · {fmt(prev.workout.date)} ·{' '}
                {prev.move.sets
                  .filter((s) => s.type !== 'W')
                  .map(describe)
                  .join('  /  ')}
              </>
            ) : (
              ' · sin registros previos'
            )}
          </span>
        </div>
        <div>
          <Trophy {...I} />
          <span>
            <b>Récord</b> · {p.best ? `${num(p.best)} kg máx. estimado` : 'sin marca previa'}
          </span>
        </div>
        <div>
          <Timer {...I} />
          <span>
            <b>Descanso</b> · {clock(restS)}
          </span>
        </div>
      </div>
      <div className="row wrap lg-actions">
        <button className="btn" onClick={p.onReuse} disabled={!prev}>
          <Copy {...I} />
          Usar anterior
        </button>
        <button className="btn" onClick={p.onTools}>
          <Calculator {...I} />
          Progresión y discos
        </button>
      </div>

      <div className="lg-sets" role="group" aria-label={`Series de ${m.exercise.name}`}>
        <div className="lg-row lg-th" aria-hidden="true">
          <span>Serie</span>
          <span>
            Anterior<span className="lg-desktop"> · obj.</span>
          </span>
          <span>kg</span>
          <span>Reps</span>
          <span>{effLabel}</span>
          <span>
            <span className="lg-sr">Hecha</span>
          </span>
        </div>
        {m.sets.map((s, si) => {
          const ps = prev?.move.sets[si],
            t = s.target,
            last = !s.drops?.length,
            isOpen = p.open === s.id,
            n = m.sets.slice(0, si + 1).filter((x) => x.type !== 'W').length
          return (
            <div
              key={s.id}
              className="lg-setwrap"
              data-current={(p.step && si === curSet) || undefined}
              data-done={s.done || undefined}
            >
              <div className="lg-row" role="group" aria-label={`Serie ${si + 1}`}>
                <button
                  className={'lg-type t-' + s.type}
                  aria-expanded={isOpen}
                  aria-label={`Opciones de la serie ${si + 1}`}
                  onClick={() => p.onOpen(isOpen ? null : s.id)}
                >
                  {s.type === 'R' ? n : s.type === 'F' ? `${n}F` : 'W'}
                  {s.drops?.length ? <small>D</small> : null}
                </button>
                <span className="lg-prev">
                  <span className="lg-desktop">{ps ? describe(ps) : '—'}</span>
                  <span className="lg-past">{ps ? num(ps.kg ?? 0, 2) + '×' + (ps.reps ?? 0) : '—'}</span>
                  {t && (t.kg != null || t.reps != null || t.rpe != null) && (
                    <small>
                      obj. {t.kg != null ? `${show(t.kg)} kg` : ''}
                      {t.reps != null ? ` ×${t.reps}` : ''}
                      {t.rpe != null ? ` · ${scale} ${eff(t)}` : ''}
                    </small>
                  )}
                </span>
                <NumField
                  label={`Kilos serie ${si + 1}`}
                  cell={`${i}-${si}-kg`}
                  value={s.kg}
                  placeholder={show(t?.kg ?? ps?.kg)}
                  max={1000}
                  onValue={(v) => p.setSet(si, (x) => ({ ...x, kg: v }))}
                />
                <NumField
                  label={`Repeticiones serie ${si + 1}`}
                  cell={`${i}-${si}-reps`}
                  decimal={false}
                  value={s.reps}
                  placeholder={show(t?.reps ?? ps?.reps)}
                  max={500}
                  onValue={(v) => setReps(si, v, last)}
                />
                <NumField
                  label={`${effLabel} serie ${si + 1}`}
                  value={eff(s)}
                  placeholder={show(eff(t || {}))}
                  max={10}
                  onValue={(v) => p.setSet(si, (x) => ({ ...x, rpe: toRpe(v) }))}
                />
                <button
                  className="lg-done"
                  aria-pressed={!!s.done}
                  aria-label={s.done ? `Desmarcar serie ${si + 1}` : `Completar serie ${si + 1}`}
                  onClick={() => p.complete(si)}
                >
                  {p.records.includes(s.id) ? <Trophy {...I} /> : <Check {...I} />}
                </button>
              </div>
              {s.drops?.map((d, j) => (
                <div className="lg-row lg-drop" key={j}>
                  <span className="lg-type">
                    <CornerDownRight {...I} />
                  </span>
                  <span className="lg-prev small">Baja {j + 1}</span>
                  <NumField
                    label={`Kilos reducción ${j + 1}`}
                    value={d.kg}
                    invalid={d.kg == null && d.reps != null}
                    onValue={(v) =>
                      p.setSet(si, (x) => ({
                        ...x,
                        drops: x.drops!.map((y, k) => (k === j ? { ...y, kg: v } : y)),
                      }))
                    }
                  />
                  <NumField
                    label={`Repeticiones reducción ${j + 1}`}
                    decimal={false}
                    value={d.reps}
                    invalid={d.reps == null && d.kg != null}
                    onValue={(v) =>
                      p.setSet(si, (x) => ({
                        ...x,
                        drops: x.drops!.map((y, k) => (k === j ? { ...y, reps: v } : y)),
                        ...(j === x.drops!.length - 1 && v != null ? { time: now() } : {}),
                      }))
                    }
                  />
                  <NumField
                    label={`${effLabel} reducción ${j + 1}`}
                    value={eff(d)}
                    max={10}
                    onValue={(v) =>
                      p.setSet(si, (x) => ({
                        ...x,
                        drops: x.drops!.map((y, k) => (k === j ? { ...y, rpe: toRpe(v) } : y)),
                      }))
                    }
                  />
                  <button
                    className="icon"
                    aria-label={`Quitar reducción ${j + 1}`}
                    onClick={() =>
                      p.setSet(si, (x) => {
                        const drops = x.drops!.filter((_, k) => k !== j)
                        const { drops: _d, ...r } = x
                        return drops.length ? { ...r, drops } : r
                      })
                    }
                  >
                    <X {...I} />
                  </button>
                </div>
              ))}
              {isOpen && (
                <div className="lg-opts">
                  <div className="lg-seg" role="radiogroup" aria-label="Tipo de serie">
                    {kinds.map((k) => (
                      <button
                        key={k.k}
                        role="radio"
                        aria-checked={s.type === k.k}
                        disabled={k.k === 'W' && !!s.drops?.length}
                        onClick={() => p.setSet(si, (x) => ({ ...x, type: k.k }))}
                      >
                        {k.label}
                      </button>
                    ))}
                  </div>
                  <label className="lg-time">
                    Hora
                    <input
                      type="time"
                      value={s.time || ''}
                      onChange={(e) => p.setSet(si, (x) => ({ ...x, time: e.target.value || undefined }))}
                    />
                  </label>
                  <button
                    className="btn"
                    disabled={s.type === 'W' || (s.drops?.length || 0) >= 14}
                    onClick={() => p.setSet(si, (x) => ({ ...x, drops: [...(x.drops || []), {}] }))}
                  >
                    <Plus {...I} />
                    Reducción
                  </button>
                  <button
                    className="btn"
                    onClick={() => {
                      p.setMove((x) => ({ ...x, sets: x.sets.filter((y) => y.id !== s.id) }))
                      p.onOpen(null)
                    }}
                  >
                    <Trash2 {...I} />
                    Borrar serie
                  </button>
                  {s.type === 'W' && (
                    <span className="small muted">Las descendentes no admiten calentamiento.</span>
                  )}
                </div>
              )}
            </div>
          )
        })}
        {!m.sets.length && <p className="muted small lg-nosets">Sin series. Añade una para registrar.</p>}
      </div>
      <div className="row wrap lg-foot">
        <button
          className="btn"
          onClick={() =>
            p.setMove((x) => {
              const l = x.sets[x.sets.length - 1]
              return {
                ...x,
                sets: [...x.sets, blankSet(l?.type === 'W' ? 'R' : (l?.type ?? 'R'), l?.target)],
              }
            })
          }
        >
          <Plus {...I} />
          Añadir serie
        </button>
        {p.step && (
          <div className="row lg-stepnav">
            <button className="icon" onClick={p.onPrev} disabled={i === 0} aria-label="Ejercicio anterior">
              <ChevronLeft {...I} />
            </button>
            {i < p.count - 1 ? (
              <button
                className={'btn ' + (allDone ? 'primary' : '')}
                aria-label="Siguiente ejercicio"
                onClick={p.onNext}
              >
                <span>
                  Siguiente<span className="lg-full-label"> ejercicio</span>
                </span>
                <ChevronRight {...I} />
              </button>
            ) : (
              <button className={'btn ' + (allDone ? 'primary' : '')} onClick={p.onFinish}>
                <Check {...I} />
                Terminar
              </button>
            )}
          </div>
        )}
      </div>
    </article>
  )
}

function Tools({
  m,
  prev,
  onClose,
  onApply,
}: {
  m: Move
  prev?: Move
  onClose: () => void
  onApply: (fn: (m: Move) => Move, msg: string) => void
}) {
  const [tab, setTab] = useState('Progresión')
  const first = firstWorkKg(m)
  const [work, setWork] = useState<number | undefined>(first)
  const [bar, setBar] = useState<number | undefined>(20)
  const [load, setLoad] = useState<number | undefined>(
    m.sets.find((s) => !s.done && s.kg != null)?.kg ?? first,
  )
  const ref = referenceSet(prev)
  const targetReps = m.sets.find((s) => s.type !== 'W' && s.target?.reps != null)?.target?.reps ?? 10
  const prop = progression(ref, targetReps)
  const warm = warmups(work || 0, bar || 20)
  const pl = load != null ? plates(load, bar ?? 20) : null
  return (
    <Modal title={m.exercise.name} onClose={onClose}>
      <div className="stack">
        <Tabs items={['Progresión', 'Calentamiento', 'Discos']} value={tab} onChange={setTab} />
        {tab === 'Progresión' &&
          (prop && ref ? (
            <>
              <p className="muted">
                Referencia: {setLabel(ref)} · objetivo {targetReps} repeticiones.
              </p>
              <div className="lg-big">
                <TrendingUp {...I} />
                <b>
                  {show(prop.kg)} kg × {prop.reps}
                </b>
              </div>
              <p>{prop.reason}</p>
              <div className="row end">
                <button
                  className="btn primary"
                  onClick={() =>
                    onApply(
                      (x) => ({
                        ...x,
                        sets: x.sets.map((s) =>
                          s.done || s.type === 'W' ? s : { ...s, kg: prop.kg, reps: prop.reps },
                        ),
                      }),
                      'Propuesta aplicada a las series pendientes.',
                    )
                  }
                >
                  Aplicar a series pendientes
                </button>
              </div>
            </>
          ) : (
            <p className="muted">
              Sin una sesión anterior con peso y repeticiones no hay propuesta. Registra hoy y la tendrás la
              próxima vez.
            </p>
          ))}
        {tab === 'Calentamiento' && (
          <>
            <div className="lg-grid2">
              <label>
                Peso de trabajo (kg)
                <NumField label="Peso de trabajo" value={work} onValue={setWork} max={1000} />
              </label>
              <label>
                Barra (kg)
                <NumField label="Peso de la barra" value={bar} onValue={setBar} max={50} />
              </label>
            </div>
            {!work ? (
              <p className="muted">Introduce el peso de trabajo para calcular el calentamiento.</p>
            ) : !warm.length ? (
              <p className="muted">Con esta carga no hace falta calentamiento adicional.</p>
            ) : (
              <>
                <ol className="lg-warm">
                  {warm.map((e, k) => (
                    <li key={k}>
                      <b>{show(e.kg)} kg</b> × {e.reps}
                    </li>
                  ))}
                </ol>
                <div className="row end">
                  <button
                    className="btn primary"
                    onClick={() =>
                      onApply(
                        (x) => ({
                          ...x,
                          sets: [
                            ...warm.map((e) => ({ ...blankSet('W'), kg: e.kg, reps: e.reps })),
                            ...x.sets,
                          ],
                        }),
                        `${warm.length} series de calentamiento añadidas.`,
                      )
                    }
                  >
                    <Plus {...I} />
                    Añadir {warm.length} series
                  </button>
                </div>
              </>
            )}
          </>
        )}
        {tab === 'Discos' && (
          <>
            <div className="lg-grid2">
              <label>
                Carga total (kg)
                <NumField label="Carga total" value={load} onValue={setLoad} max={1000} />
              </label>
              <label>
                Barra (kg)
                <NumField label="Peso de la barra" value={bar} onValue={setBar} max={50} />
              </label>
            </div>
            {load == null ? (
              <p className="muted">Introduce la carga para ver el reparto.</p>
            ) : !pl ? (
              <p className="error">La carga debe ser igual o mayor que la barra.</p>
            ) : (
              <>
                <p className="kicker">Por lado</p>
                {pl.side.length ? (
                  <div className="lg-plates">
                    {pl.side.map((x, k) => (
                      <span key={k} className="lg-plate" style={{ height: 28 + x * 2 }}>
                        {show(x)}
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="muted">Solo la barra.</p>
                )}
                {pl.rest > 0 && (
                  <p className="small muted">
                    Sobran {show(pl.rest)} kg que no cuadran con los discos estándar.
                  </p>
                )}
              </>
            )}
          </>
        )}
      </div>
    </Modal>
  )
}

function RestBar({
  rest,
  now: t,
  onAdd,
  onHide,
  onStop,
}: {
  rest: RestState
  now: number
  onAdd: (d: number) => void
  onHide: () => void
  onStop: () => void
}) {
  const left = Math.max(0, (rest.end - t) / 1000)
  if (rest.hidden)
    return (
      <button className="lg-restpill" onClick={onHide} aria-label="Mostrar descanso">
        <Timer {...I} />
        {clock(left)}
      </button>
    )
  return (
    <div className="lg-rest" role="timer" aria-live="off" aria-label="Descanso">
      <div className="lg-rest-time">
        <span className="kicker">Descanso</span>
        <b>{clock(left)}</b>
        <small>{rest.label}</small>
      </div>
      <div className="lg-bar" aria-hidden>
        <i style={{ width: `${Math.min(100, (left / rest.total) * 100)}%` }} />
      </div>
      <div className="row">
        <button className="icon" onClick={() => onAdd(-15)} aria-label="Restar 15 segundos">
          <Minus {...I} />
        </button>
        <button className="icon" onClick={() => onAdd(15)} aria-label="Sumar 15 segundos">
          <Plus {...I} />
        </button>
        <button className="icon" onClick={onHide} aria-label="Ocultar contador">
          <EyeOff {...I} />
        </button>
        <button className="icon" onClick={onStop} aria-label="Terminar descanso">
          <X {...I} />
        </button>
      </div>
    </div>
  )
}

function Summary({
  w,
  records,
  scale,
  onOpen,
  onNotes,
}: {
  w: Workout
  records: string[]
  scale: 'RPE' | 'RIR'
  onOpen: (i: number) => void
  onNotes: (n: string) => void
}) {
  return (
    <div className="stack">
      <div className="panel lg-summary">
        {w.moves.map((m, i) => (
          <button key={m.exercise.id + i} className="lg-sumrow" onClick={() => onOpen(i)}>
            <span className="lg-idx">{i + 1}</span>
            <span>
              <b>{m.exercise.name}</b>
              <small className="muted">
                {m.sets
                  .filter((s) => s.kg != null || s.reps != null)
                  .map(
                    (s) =>
                      (s.type !== 'R' ? s.type + ' ' : '') +
                      setLabel(scale === 'RIR' && s.rpe != null ? { ...s, rpe: undefined } : s) +
                      (records.includes(s.id) ? ' ★' : ''),
                  )
                  .join(' · ') || 'Sin datos'}
              </small>
            </span>
            <span className="small">{num(volume({ moves: [m] }), 0)} kg</span>
          </button>
        ))}
      </div>
      <label className="panel">
        <span className="kicker">Notas de la sesión</span>
        <textarea
          rows={4}
          value={w.notes}
          placeholder="Sensaciones, molestias, material…"
          onChange={(e) => onNotes(e.target.value)}
        />
      </label>
    </div>
  )
}

/* =================== CARDIO =================== */
const units: Record<keyof typeof cardioRules, { decimal: boolean }> = {
  minutes: { decimal: false },
  km: { decimal: true },
  kcal: { decimal: false },
  bpm: { decimal: false },
  steps: { decimal: false },
}

export function Cardio({ data, toast, initial, editing, save, leave, discard }: LogProps) {
  const [form, setForm] = useState<CardioForm>(() => fromCardio(initial.cardio))
  const [name, setName] = useState(initial.name)
  const [date, setDate] = useState(initial.date || today())
  const [start, setStart] = useState(initial.start || now())
  const [notes, setNotes] = useState(initial.notes)
  const [tried, setTried] = useState(false)
  const [dialog, setDialog] = useState<'leave' | 'discard' | null>(null)
  const errs = cardioErrors(form)
  const bad = Object.keys(errs).length > 0
  const dirty = !eq(
    { form, name, date, start, notes },
    {
      form: fromCardio(initial.cardio),
      name: initial.name,
      date: initial.date || today(),
      start: initial.start || start,
      notes: initial.notes,
    },
  )
  const set = (k: keyof CardioForm, v: string) => setForm((f) => ({ ...f, [k]: v }))
  const recent = useMemo(
    () =>
      data.workouts
        .filter((x) => x.cardio && x.id !== initial.id)
        .sort((a, b) => (b.date + b.start).localeCompare(a.date + a.start)),
    [data.workouts, initial.id],
  )
  const sameMode = recent.filter((x) => x.cardio!.mode === form.mode).slice(0, 4)
  const mins = Number(parseNum(form.minutes)) || 0,
    km = parseNum(form.km) || undefined
  function submit() {
    setTried(true)
    if (bad) {
      requestAnimationFrame(() => {
        const first = document.querySelector<HTMLInputElement>('.lg-cardio input[aria-invalid="true"]')
        first?.focus({ preventScroll: true })
        first?.scrollIntoView({ block: 'center' })
      })
      return
    }
    const c = toCardio(form)
    const w: Workout = {
      ...initial,
      name: name.trim() || `Cardio · ${c.mode}`,
      date,
      start,
      end: endTime(start, c.minutes),
      notes,
      cardio: c,
      moves: [],
      volume: 0,
      ...(editing ? { updated: new Date().toISOString() } : {}),
    }
    save(w)
  }
  const copy = (x: Workout) => {
    setForm({ ...fromCardio(x.cardio), minutes: form.minutes || String(x.cardio!.minutes) })
    toast('Métricas copiadas. Ajusta lo que cambie.')
  }
  return (
    <div className="lg-root">
      <Header
        title={editing ? 'Editar cardio' : 'Cardio'}
        eyebrow={editing ? fmt(initial.date, { day: 'numeric', month: 'long' }) : 'Registro aeróbico'}
        back={() => (dirty ? setDialog('leave') : leave())}
      >
        <button className="btn" onClick={() => (dirty ? setDialog('discard') : discard())}>
          <Trash2 {...I} />
          {editing ? 'Descartar cambios' : 'Descartar'}
        </button>
        <button className="btn primary" onClick={submit}>
          <Check {...I} />
          {editing ? 'Guardar' : 'Guardar sesión'}
        </button>
      </Header>
      <form
        className="lg-layout lg-cardio"
        noValidate
        onSubmit={(e) => {
          e.preventDefault()
          submit()
        }}
      >
        <section className="lg-main stack">
          <fieldset className="panel lg-fieldset">
            <legend className="kicker">Modalidad</legend>
            <div className="lg-modes" role="radiogroup" aria-label="Modalidad">
              {modes.map((m) => (
                <button
                  type="button"
                  key={m}
                  role="radio"
                  aria-checked={form.mode === m}
                  onClick={() => set('mode', m)}
                >
                  {m}
                </button>
              ))}
            </div>
          </fieldset>
          <div className="panel">
            <div className="lg-metrics">
              {(Object.keys(cardioRules) as (keyof typeof cardioRules)[]).map((k) => {
                const r = cardioRules[k]
                const err = tried || form[k] ? errs[k] : undefined
                return (
                  <label key={k} className={k === 'minutes' ? 'lg-span' : ''}>
                    <span>
                      {r.label}
                      {r.required ? ' *' : ''}{' '}
                      {k !== 'steps' && <span className="muted small">({r.unit})</span>}
                    </span>
                    <input
                      inputMode={units[k].decimal ? 'decimal' : 'numeric'}
                      enterKeyHint="next"
                      data-nav=""
                      onKeyDown={nav}
                      value={form[k]}
                      aria-invalid={!!err || undefined}
                      aria-describedby={err ? `lg-e-${k}` : undefined}
                      placeholder={r.required ? '45' : 'Opcional'}
                      onChange={(e) => set(k, e.target.value)}
                    />
                    {err && (
                      <span className="error small" id={`lg-e-${k}`}>
                        {err}
                      </span>
                    )}
                  </label>
                )
              })}
            </div>
          </div>
          <div className="panel stack">
            <div className="lg-grid2">
              <label>
                Fecha
                <input
                  type="date"
                  value={date}
                  max={today()}
                  onChange={(e) => e.target.value && setDate(e.target.value)}
                />
              </label>
              <label>
                Inicio
                <input
                  type="time"
                  value={start}
                  onChange={(e) => e.target.value && setStart(e.target.value)}
                />
              </label>
            </div>
            <label>
              Nombre
              <input
                value={name}
                maxLength={80}
                placeholder={`Cardio · ${form.mode}`}
                onChange={(e) => setName(e.target.value)}
              />
            </label>
            <label>
              Notas
              <textarea
                rows={3}
                value={notes}
                placeholder="Ritmo, terreno, sensaciones…"
                onChange={(e) => setNotes(e.target.value)}
              />
            </label>
          </div>
          {tried && bad && (
            <p className="error" role="alert">
              Hay valores fuera de rango. Corrígelos para guardar.
            </p>
          )}
          <div className="row end">
            <button type="submit" className="btn primary">
              <Check {...I} />
              {editing ? 'Guardar cambios' : 'Guardar sesión'}
            </button>
          </div>
        </section>
        <aside className="lg-aside stack">
          <div className="lg-stats lg-stats-col">
            <div>
              <span className="kicker">Duración</span>
              <b>{mins ? `${mins} min` : '—'}</b>
            </div>
            <div>
              <span className="kicker">Ritmo</span>
              <b>{pace(mins, km) ? `${pace(mins, km)} /km` : '—'}</b>
            </div>
            <div>
              <span className="kicker">Velocidad</span>
              <b>{km && mins ? `${num(km / (mins / 60))} km/h` : '—'}</b>
            </div>
            <div>
              <span className="kicker">Fin</span>
              <b>{mins ? endTime(start, mins) : '—'}</b>
            </div>
          </div>
          <div>
            <p className="kicker">Últimas de {form.mode.toLowerCase()}</p>
            {sameMode.length ? (
              <ul className="lg-recent">
                {sameMode.map((x) => (
                  <li key={x.id}>
                    <span>
                      <b>{fmt(x.date)}</b> · {x.cardio!.minutes} min
                      {x.cardio!.km != null ? ` · ${num(x.cardio!.km)} km` : ''}
                      {x.cardio!.bpm ? ` · ${x.cardio!.bpm} lpm` : ''}
                    </span>
                    <button
                      type="button"
                      className="icon"
                      aria-label={`Copiar métricas del ${fmt(x.date)}`}
                      onClick={() => copy(x)}
                    >
                      <Copy {...I} />
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="small muted">Sin sesiones anteriores de esta modalidad.</p>
            )}
          </div>
          <p className="small muted">El cardio cuenta para carga y logros, no para la racha de fuerza.</p>
        </aside>
      </form>
      {dialog === 'leave' && (
        <Confirm
          danger
          title="Salir sin guardar"
          label="Salir"
          onClose={() => setDialog(null)}
          onConfirm={() => {
            setDialog(null)
            leave()
          }}
        >
          <p>Los datos de este formulario no se guardarán.</p>
        </Confirm>
      )}
      {dialog === 'discard' && (
        <Confirm
          danger
          title={editing ? 'Descartar cambios' : 'Descartar cardio'}
          label="Descartar"
          onClose={() => setDialog(null)}
          onConfirm={() => {
            setDialog(null)
            discard()
          }}
        >
          <p>{editing ? 'El registro guardado no se modificará.' : 'Se perderá lo que has rellenado.'}</p>
        </Confirm>
      )}
    </div>
  )
}
