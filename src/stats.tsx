import { Medal, roman } from './Medal'
import './awards.css'
import { useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react'
import {
  Trophy,
  CalendarDays,
  Search,
  Dumbbell,
  HeartPulse,
  Lock,
  ChevronLeft,
  ChevronRight,
  Pause,
  Play,
  RotateCcw,
  X,
  Scale,
  Check,
} from 'lucide-react'
import { type Props, type Data, modes, num, fmt, today, add, duration } from './model'
import { Header, Empty, Tabs, Modal } from './ui'
import { streak } from './metrics'
import { Chart, Meter } from './stat-chart'
import {
  analyze,
  liftSummary,
  ranges,
  cardioStats,
  type CardioFilter,
  freshness,
  relative,
  dotsNow,
  computeAchievements,
  fresh,
  tree,
  families,
  closedMonths,
  monthly,
  hm,
  tons,
  diffDays,
  levels,
  type Achievement,
  type MonthSummary,
} from './stat-logic'
import './stats.css'

export { levels }

const short = (d: string) => fmt(d)
const I = 19

/** Detecta cuando la sección pasa de oculta (display:none) a visible. */
function useShown(ref: RefObject<HTMLElement | null>, onShow?: () => void) {
  const [shown, setShown] = useState(false)
  const cb = useRef(onShow)
  useEffect(() => {
    cb.current = onShow
  })
  useEffect(() => {
    const el = ref.current
    if (!el) return
    if (typeof IntersectionObserver === 'undefined') {
      setShown(true)
      cb.current?.()
      return
    }
    let prev = false
    const io = new IntersectionObserver((es) => {
      const v = es.some((e) => e.isIntersecting)
      if (v && !prev) cb.current?.()
      prev = v
      setShown(v)
    })
    io.observe(el)
    return () => io.disconnect()
  }, [ref])
  return shown
}

function Stat({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="st-stat">
      <span className="kicker">{label}</span>
      <strong>{value}</strong>
      {note && <span className="small muted">{note}</span>}
    </div>
  )
}

/* ======================= ESTADÍSTICAS ======================= */
export function Stats({ data, go }: Props) {
  const [tab, setTab] = useState('Fuerza')
  const news = fresh(data).length
  const t = today(),
    from = add(t, -29)
  const recent = data.workouts.filter((w) => w.date >= from && w.date <= t)
  const { prs } = analyze(data)
  const lastPr = prs.at(-1)
  const vol = recent
    .filter((w) => !w.cardio)
    .reduce(
      (n, w) =>
        n +
        (w.volume ??
          w.moves.reduce(
            (z, m) =>
              z +
              m.sets.reduce(
                (y, s) => y + [s, ...(s.drops || [])].reduce((x, e) => x + (e.kg || 0) * (e.reps || 0), 0),
                0,
              ),
            0,
          )),
      0,
    )
  const months = closedMonths(data)
  return (
    <section className="st">
      <Header title="Estadísticas" eyebrow="Rendimiento">
        <button className="btn" onClick={() => go('monthly')}>
          <CalendarDays size={I} />
          Resumen mensual
        </button>
        <button className="btn" onClick={() => go('health')}>
          <HeartPulse size={I} />
          Salud
        </button>
        <button className="btn dark" onClick={() => go('achievements')}>
          <Trophy size={I} />
          Logros
          {news > 0 && (
            <span className="st-badge" aria-label={`${news} novedades`}>
              {news}
            </span>
          )}
        </button>
      </Header>
      <div className="st-hero">
        <div>
          <span className="kicker">Últimos 30 días</span>
          <p className="st-lead">
            {recent.length ? (
              <>
                {recent.length} {recent.length === 1 ? 'sesión' : 'sesiones'},{' '}
                {hm(recent.reduce((n, w) => n + duration(w), 0))} de trabajo y {tons(vol)} movidos.
              </>
            ) : (
              'Sin sesiones en los últimos 30 días.'
            )}
          </p>
        </div>
        <div className="st-hero-grid">
          <Stat
            label="Racha"
            value={`${streak(data)} ${streak(data) === 1 ? 'día' : 'días'}`}
            note="De fuerza, semanas válidas"
          />
          <Stat
            label="Último récord"
            value={lastPr ? `${num(lastPr.e1rm)} kg` : '—'}
            note={lastPr ? `${lastPr.name} · ${short(lastPr.date)}` : 'Aún sin marcas superadas'}
          />
          <Stat
            label="Meses cerrados"
            value={String(months.length)}
            note={months.length ? 'Disponibles en el resumen' : 'Sin meses completos'}
          />
        </div>
      </div>
      <Tabs items={['Fuerza', 'Cardio', 'Cuerpo']} value={tab} onChange={setTab} />
      <div className="st-tab">
        {tab === 'Fuerza' && <Strength data={data} go={go} />}
        {tab === 'Cardio' && <CardioPanel data={data} go={go} />}
        {tab === 'Cuerpo' && <Body data={data} go={go} />}
      </div>
    </section>
  )
}

function Strength({ data, go }: Pick<Props, 'data' | 'go'>) {
  const { lifts } = analyze(data)
  const [q, setQ] = useState('')
  const [sel, setSel] = useState<string | null>(null)
  const [metric, setMetric] = useState('1RM estimado')
  if (!lifts.length)
    return (
      <Empty title="Aún no hay series de fuerza">
        <p className="muted">
          Registra una sesión con kilos y repeticiones para ver máximos, récords por rango y evolución.
        </p>
        <button className="btn primary mt" onClick={() => go('home')}>
          <Dumbbell size={I} />
          Ir a entrenar
        </button>
      </Empty>
    )
  const ql = q
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
  const shown = lifts.filter(
    (l) =>
      !ql ||
      l.name
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .includes(ql),
  )
  const lift =
    lifts.find((l) => l.key === sel) || lifts.find((l) => l.exercise.id === 'bench-press') || lifts[0]
  const s = liftSummary(lift)
  const pts = lift.sessions
    .filter((x) => (metric === 'Volumen' ? x.volume > 0 : x.sets > 0))
    .map((x) => ({
      label: short(x.date),
      value: metric === 'Volumen' ? x.volume : metric === 'Carga máxima' ? x.kg : x.e1rm,
      note: `${num(x.kg)} kg × ${x.reps}`,
    }))
  return (
    <div className="st-split">
      <aside className="st-list">
        <label className="st-search">
          <span className="sr-only">Buscar ejercicio</span>
          <Search size={I} aria-hidden="true" />
          <input
            type="search"
            placeholder="Buscar ejercicio"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </label>
        <div className="st-options" role="listbox" aria-label="Ejercicios con registros">
          {shown.map((l) => (
            <button
              key={l.key}
              role="option"
              aria-selected={l.key === lift.key}
              className="st-option"
              onClick={(e) => {
                setSel(l.key)
                setQ('')
                e.currentTarget.blur()
              }}
            >
              <span>{l.name}</span>
              <span className="small muted">
                {l.muscle} · {l.sessions.length} ses.
              </span>
            </button>
          ))}
          {!shown.length && <p className="small muted">Ningún ejercicio coincide con «{q}».</p>}
        </div>
      </aside>
      <div className="stack">
        <div className="between wrap">
          <div>
            <span className="kicker">{lift.muscle}</span>
            <h2>{lift.name}</h2>
          </div>
          <span className="small muted">Última vez {s.last ? short(s.last) : '—'}</span>
        </div>
        <div className="st-stats">
          <Stat label="Carga máxima" value={`${num(s.kg)} kg`} />
          <Stat label="1RM estimado" value={`${num(s.e1rm)} kg`} note="Brzycki" />
          <Stat label="Volumen total" value={tons(s.volume)} />
          <Stat label="Sesiones" value={String(s.sessions)} />
        </div>
        <div className="panel">
          <Tabs items={['1RM estimado', 'Carga máxima', 'Volumen']} value={metric} onChange={setMetric} />
          <Chart
            title={`${metric} por sesión`}
            unit="kg"
            points={pts}
            kind={metric === 'Volumen' ? 'bar' : 'line'}
            decimals={metric === 'Volumen' ? 0 : 1}
          />
        </div>
        <div>
          <h3>Récords por rango</h3>
          <div className="st-ranges">
            {ranges.map((r, i) => {
              const rec = lift.records[i]
              return (
                <div key={r.label} className="st-range">
                  <span className="kicker">{r.label}</span>
                  {rec ? (
                    <>
                      <strong>{num(rec.kg)} kg</strong>
                      <span className="small muted">
                        {rec.reps} reps · {short(rec.date)}
                      </span>
                    </>
                  ) : (
                    <span className="small muted">Sin serie en este rango</span>
                  )}
                </div>
              )
            })}
          </div>
        </div>
      </div>
    </div>
  )
}

function CardioPanel({ data, go }: Pick<Props, 'data' | 'go'>) {
  const [mode, setMode] = useState<CardioFilter>('Todas')
  const [metric, setMetric] = useState('Duración')
  const all = cardioStats(data)
  const c = cardioStats(data, mode)
  if (!all.sessions)
    return (
      <Empty title="Aún no hay cardio">
        <p className="muted">
          Registra una sesión de cardio para seguir duración, distancia y calorías por modalidad.
        </p>
        <button className="btn primary mt" onClick={() => go('cardio')}>
          <HeartPulse size={I} />
          Registrar cardio
        </button>
      </Empty>
    )
  const used = modes.filter((m) => data.workouts.some((w) => w.cardio?.mode === m))
  const asc = [...c.list].reverse()
  const pick = (w: (typeof asc)[number]) =>
    metric === 'Distancia'
      ? w.cardio!.km || 0
      : metric === 'Calorías'
        ? w.cardio!.kcal || 0
        : w.cardio!.minutes
  const unit = metric === 'Distancia' ? 'km' : metric === 'Calorías' ? 'kcal' : 'min'
  return (
    <div className="stack">
      <label className="st-inline">
        Modalidad
        <select value={mode} onChange={(e) => setMode(e.target.value as CardioFilter)}>
          <option value="Todas">Todas ({all.sessions})</option>
          {used.map((m) => (
            <option key={m} value={m}>
              {m}
            </option>
          ))}
        </select>
      </label>
      {!c.sessions ? (
        <Empty title={`Sin sesiones de ${mode.toLowerCase()}`}>
          <button className="btn mt" onClick={() => setMode('Todas')}>
            Ver todas
          </button>
        </Empty>
      ) : (
        <>
          <div className="st-stats">
            <Stat label="Sesiones" value={String(c.sessions)} />
            <Stat label="Duración" value={hm(c.minutes)} />
            <Stat label="Distancia" value={`${num(c.km)} km`} />
            <Stat label="Calorías" value={`${num(c.kcal, 0)} kcal`} />
            {c.steps > 0 && <Stat label="Pasos" value={num(c.steps, 0)} />}
          </div>
          <div className="panel">
            <Tabs items={['Duración', 'Distancia', 'Calorías']} value={metric} onChange={setMetric} />
            <Chart
              title={`${metric} por sesión`}
              unit={unit}
              kind="bar"
              decimals={metric === 'Distancia' ? 1 : 0}
              points={asc.map((w) => ({ label: short(w.date), value: pick(w), note: w.cardio!.mode }))}
            />
          </div>
          <div>
            <h3>Sesiones recientes</h3>
            <ul className="st-rows">
              {c.list.slice(0, 8).map((w) => (
                <li key={w.id}>
                  <span>
                    <strong>{w.cardio!.mode}</strong>
                    <span className="small muted"> · {short(w.date)}</span>
                  </span>
                  <span className="small">
                    {hm(w.cardio!.minutes)}
                    {w.cardio!.km ? ` · ${num(w.cardio!.km)} km` : ''}
                    {w.cardio!.kcal ? ` · ${num(w.cardio!.kcal, 0)} kcal` : ''}
                    {w.cardio!.bpm ? ` · ${w.cardio!.bpm} lpm` : ''}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </>
      )}
    </div>
  )
}

function Body({ data, go }: Pick<Props, 'data' | 'go'>) {
  const { groups, chain } = freshness(data)
  const rel = relative(data),
    d = dotsNow(data)
  const [lift, setLift] = useState('Sentadilla')
  const cur = rel.find((r) => r.label === lift) || rel[0]
  const tot = chain.anterior + chain.posterior
  const diff = tot ? Math.round(((chain.anterior - chain.posterior) / tot) * 100) : 0
  return (
    <div className="stack">
      <div>
        <div className="between wrap">
          <h2>Estímulo muscular</h2>
          <span className="small muted">Series efectivas en 30 días</span>
        </div>
        <div className="st-muscles">
          {groups.map((g) => (
            <div key={g.muscle} className={g.stale ? 'st-muscle stale' : 'st-muscle'}>
              <span className="kicker">{g.muscle}</span>
              <strong>
                {g.days === null
                  ? 'Sin registro'
                  : g.days === 0
                    ? 'Hoy'
                    : `${g.days} ${g.days === 1 ? 'día' : 'días'}`}
              </strong>
              <span className="small muted">
                {g.sets30} series{g.stale ? ' · 7+ días sin estímulo' : ''}
              </span>
            </div>
          ))}
        </div>
        <div className="st-chain mt">
          <div className="between small">
            <span>Cadena anterior · {chain.anterior}</span>
            <span>{chain.posterior} · Cadena posterior</span>
          </div>
          <div
            className="st-chain-bar"
            role="img"
            aria-label={`Anterior ${chain.anterior} series, posterior ${chain.posterior} series`}
          >
            <span style={{ width: tot ? `${(chain.anterior / tot) * 100}%` : '50%' }} />
          </div>
          <p className="small muted">
            {!tot
              ? 'Sin series en los últimos 30 días.'
              : Math.abs(diff) <= 20
                ? 'Reparto equilibrado entre cadenas.'
                : diff > 0
                  ? `La cadena anterior acumula un ${diff} % más de series. `
                  : `La cadena posterior acumula un ${-diff} % más de series. `}
          </p>
        </div>
      </div>
      <div>
        <div className="between wrap">
          <h2>Fuerza relativa</h2>
          <span className="small muted">1RM estimado ÷ peso corporal más cercano</span>
        </div>
        {!data.weights.length ? (
          <Empty title="Falta el peso corporal">
            <p className="muted">Con un pesaje se calcula la fuerza relativa y el DOTS.</p>
            <button className="btn primary mt" onClick={() => go('weight')}>
              <Scale size={I} />
              Registrar peso
            </button>
          </Empty>
        ) : (
          <>
            <div className="st-stats">
              {rel.map((r) => {
                const last = r.points.at(-1)
                return (
                  <Stat
                    key={r.id}
                    label={r.label}
                    value={last ? `${num(last.ratio, 2)}×` : '—'}
                    note={last ? `${num(last.e1rm)} kg con ${num(last.bw)} kg` : 'Sin series registradas'}
                  />
                )
              })}
              <Stat
                label="DOTS"
                value={d.score ? num(d.score, 1) : '—'}
                note={
                  d.score
                    ? `Total ${num(d.total)} kg · ${num(d.bw || 0)} kg${d.missing.length ? ` · falta ${d.missing.join(', ').toLowerCase()}` : ''}`
                    : 'Necesita algún básico'
                }
              />
            </div>
            <div className="panel">
              <Tabs items={rel.map((r) => r.label)} value={cur.label} onChange={setLift} />
              <Chart
                title={`${cur.label} · fuerza relativa`}
                unit="×"
                decimals={2}
                points={cur.points.map((p) => ({
                  label: short(p.date),
                  value: p.ratio,
                  note: `${num(p.e1rm)} kg · ${num(p.bw)} kg`,
                }))}
                empty={`Sin sesiones de ${cur.label.toLowerCase()} con peso corporal cercano.`}
              />
            </div>
          </>
        )}
      </div>
    </div>
  )
}

/* ======================= LOGROS ======================= */

export function Achievements({ data, patch, go }: Props) {
  const ref = useRef<HTMLElement>(null)
  const latest = useRef(data)
  latest.current = data
  const [news, setNews] = useState<string[]>([])
  const [tab, setTab] = useState('Logros')
  const [open, setOpen] = useState<string | null>(null)
  useShown(ref, () => {
    const d = latest.current,
      f = fresh(d)
    setNews(f.map((a) => a.id))
    const cur = levels(d),
      seen = d.seen || []
    if (cur.length !== seen.length || cur.some((v, i) => v !== seen[i])) patch({ seen: cur })
  })
  const list = computeAchievements(data),
    nodes = tree(data)
  const got = list.filter((a) => a.level > 0).length,
    lv = list.reduce((n, a) => n + a.level, 0)
  const [scope, setScope] = useState('Todos')
  const chosen = list.find((a) => a.id === open)
  const totals = nodes.filter((n) => n.done).length
  const visible = list.filter(
    (a) =>
      scope === 'Todos' ||
      (scope === 'Nuevos' ? news.includes(a.id) : scope === 'Conseguidos' ? a.level > 0 : a.level < 4),
  )
  const featured = [...list]
    .filter((a) => a.level > 0)
    .sort((a, b) => b.level - a.level)
    .slice(0, 3)
  return (
    <section className="st awards" ref={ref}>
      <Header title="Logros" back={() => go('stats')}>
        <Tabs items={['Logros', 'Árbol']} value={tab} onChange={setTab} />
      </Header>
      {tab === 'Árbol' ? (
        <Tree data={data} />
      ) : (
        <>
          <div className="award-intro">
            <div>
              <div className="kicker">Tu colección</div>
              <div className="award-score">
                {got}
                <span> / {list.length}</span>
              </div>
            </div>
            <div className="award-level">
              <b>
                {lv} de {list.length * 4} niveles
              </b>
              <Meter value={lv / (list.length * 4)} label="Niveles conseguidos" />
              <button onClick={() => setTab('Árbol')}>
                {totals} de 10 en el árbol <ChevronRight size={16} />
              </button>
            </div>
            <div className="award-show">
              {(featured.length ? featured : [list[0]]).map((a) => (
                <button
                  key={a.id}
                  onClick={() => setOpen(a.id)}
                  aria-label={'Ver ' + a.name + ' ' + roman[a.level]}
                >
                  <Medal id={a.id} level={a.level} />
                </button>
              ))}
            </div>
          </div>
          <div className="award-filters">
            {['Todos', 'Conseguidos', 'En curso', ...(news.length ? ['Nuevos'] : [])].map((label) => (
              <button key={label} aria-pressed={scope === label} onClick={() => setScope(label)}>
                {label}
                {label === 'Nuevos' ? ' · ' + news.length : ''}
              </button>
            ))}
          </div>
          {!visible.length && <p>No hay logros en este filtro. Elige Todos para ver los demás.</p>}
          {families.map((f) => {
            const items = visible
              .filter((a) => a.family === f)
              .sort((a, b) => b.level - a.level || b.progress - a.progress)
            if (!items.length) return null
            return (
              <section className="award-section" key={f}>
                <h2>{f}</h2>
                <div className="award-wall">
                  {items.map((a) => {
                    const hidden = a.secret && !a.level
                    return (
                      <button key={a.id} className="award-tile" onClick={() => setOpen(a.id)}>
                        <Medal id={a.id} level={a.level} secret={hidden} />
                        <span className="award-info">
                          <strong>{hidden ? 'Logro secreto' : a.name}</strong>
                          <span>
                            {a.level ? 'Nivel ' + roman[a.level] : 'Sin desbloquear'}
                            {news.includes(a.id) && <b>Nuevo</b>}
                          </span>
                          <Meter value={a.progress} label="Progreso" />
                          <small>
                            {hidden ? 'Reto especial' : a.level === 4 ? 'Completado' : 'Meta · ' + a.next}
                          </small>
                        </span>
                      </button>
                    )
                  })}
                </div>
              </section>
            )
          })}
          {chosen && <AwardDetail a={chosen} close={() => setOpen(null)} />}
        </>
      )}
    </section>
  )
}
function AwardDetail({ a, close }: { a: Achievement; close: () => void }) {
  const hidden = a.secret && !a.level
  return (
    <Modal title={hidden ? 'Logro secreto' : a.name} onClose={close}>
      <div className="award-details">
        <Medal id={a.id} level={a.level} secret={hidden} />
        {hidden ? (
          <p>Reto especial · {Math.round(a.progress * 100)} % del primer nivel</p>
        ) : (
          <>
            <p>{a.criterion}</p>
            <strong>Tu registro · {a.current}</strong>
            <ol>
              {a.tiers.map((tier, i) => (
                <li key={i} className={a.level > i ? 'won' : ''}>
                  <b>{roman[i + 1]}</b>
                  <span>{tier}</span>
                  {a.level > i ? (
                    <Check size={18} aria-label="Conseguido" />
                  ) : a.level === i ? (
                    <span className="next-level">Siguiente</span>
                  ) : (
                    <Lock size={15} />
                  )}
                </li>
              ))}
            </ol>
          </>
        )}
      </div>
    </Modal>
  )
}

function Tree({ data }: { data: Data }) {
  const nodes = tree(data)
  const [id, choose] = useState(
    () =>
      nodes.find((n) => !n.done && n.reqs.some((r) => r.ok))?.id ?? nodes.find((n) => !n.done)?.id ?? 'APEX',
  )
  const selected = nodes.find((n) => n.id === id)!
  return (
    <div className="skill-tree">
      <div className="map-panel">
        <div className="skill-map">
          <svg className="map-lines" viewBox="0 0 300 400" preserveAspectRatio="none" aria-hidden>
            {[0, 1, 2].map((col) => {
              const x = 50 + 100 * col
              const branch = nodes.slice(col * 3, col * 3 + 3)
              return (
                <g key={col}>
                  <path
                    className={branch[2].done ? 'lit' : ''}
                    d={`M${x},150 V122 Q${x},101 ${x === 150 ? 150 : x < 150 ? 70 : 230},101 H150`}
                  />
                  {[1, 2].map((k) => (
                    <path
                      key={k}
                      className={branch[k - 1].done ? 'lit' : ''}
                      d={`M${x},${450 - 100 * k}v-100`}
                    />
                  ))}
                </g>
              )
            })}
            <path className={nodes.some((n) => n.done && n.id.endsWith('3')) ? 'lit' : ''} d="M150 101V50" />
          </svg>
          {nodes.map((n, i) => {
            const apex = i === 9
            const row = apex ? 1 : 4 - (i % 3)
            const col = apex ? 2 : 1 + Math.floor(i / 3)
            return (
              <button
                className={'skill ' + (apex ? 'summit ' : '') + (n.done ? 'reached' : '')}
                style={{ gridColumn: col, gridRow: row }}
                aria-pressed={id === n.id}
                aria-label={n.id + ' · ' + n.name + (n.done ? ', completado' : ', pendiente')}
                onClick={() => choose(n.id)}
                key={n.id}
              >
                <Medal id={n.id} level={n.done ? (apex ? 4 : 1 + (i % 3)) : 0} tag={apex ? 'IV' : n.id} />
                <span className="map-state">{n.done ? <Check /> : <Lock />}</span>
              </button>
            )
          })}
          <span className="map-caption">
            APEX
            <br />
            <b>Zenith Prime</b>
          </span>
          <span className="map-count">{nodes.filter((n) => n.done).length} / 10</span>
        </div>
        <div className="branch-names">
          {['Fuerza', 'Constancia', 'Cardio'].map((b) => (
            <span key={b}>{b}</span>
          ))}
        </div>
      </div>
      <section className="skill-info" aria-live="polite">
        <div className="kicker">
          {selected.branch} · {selected.id} · {selected.done ? 'Completado' : 'Pendiente'}
        </div>
        <h2>{selected.name}</h2>
        <ul>
          {selected.reqs.map((r) => (
            <li key={r.label} className={r.ok ? 'won' : ''}>
              <span>{r.ok ? <Check aria-label="Conseguido" /> : <Lock aria-label="Pendiente" />}</span>
              {r.label}
            </li>
          ))}
        </ul>
        <p className="small muted">
          Elige una insignia para ver sus requisitos. Para llegar a la cima necesitas dos ramas completas y
          cuatro logros de nivel IV.
        </p>
      </section>
    </div>
  )
}

/* ======================= RESUMEN MENSUAL ======================= */
const SLIDE_MS = 6000

export function Monthly({ data, go }: Props) {
  const ref = useRef<HTMLElement>(null)
  const months = closedMonths(data)
  const [month, setMonth] = useState<string | null>(null)
  const [i, setI] = useState(0)
  const [playing, setPlaying] = useState(true)
  const shown = useShown(ref, () => {
    setI(0)
    setPlaying(true)
  })
  const m = month && months.includes(month) ? month : months[0]
  const sum = useMemo(() => (m ? monthly(data, m) : null), [data, m])
  const slides = sum ? buildSlides(sum) : []
  const lastI = slides.length - 1
  useEffect(() => {
    if (!playing || !shown || i >= lastI) return
    const id = setTimeout(() => setI((v) => Math.min(lastI, v + 1)), SLIDE_MS)
    return () => clearTimeout(id)
  }, [playing, shown, i, lastI])
  useEffect(() => {
    if (i >= lastI && lastI >= 0) setPlaying(false)
  }, [i, lastI])
  const close = () => {
    setPlaying(false)
    go('stats')
  }
  if (!sum)
    return (
      <section className="st" ref={ref}>
        <Header title="Resumen mensual" eyebrow="Tu mes" back={close} />
        <Empty title="Aún no hay meses cerrados con actividad">
          <p className="muted">Cuando termine un mes con sesiones registradas podrás repasarlo aquí.</p>
          <button className="btn mt" onClick={close}>
            Volver a estadísticas
          </button>
        </Empty>
      </section>
    )
  const s = slides[Math.min(i, lastI)]
  const idx = months.indexOf(m!)
  const change = (v: string) => {
    setMonth(v)
    setI(0)
    setPlaying(true)
  }
  return (
    <section className="st" ref={ref}>
      <Header title="Resumen mensual" eyebrow={sum.label} back={close}>
        <label className="st-inline">
          <span className="sr-only">Mes</span>
          <select value={m!} onChange={(e) => change(e.target.value)}>
            {months.map((x) => (
              <option key={x} value={x}>
                {monthly(data, x).label}
              </option>
            ))}
          </select>
        </label>
      </Header>
      <div className="st-story" data-slide={i}>
        <div className="st-bars" aria-hidden="true">
          {slides.map((_, k) => (
            <span
              key={k}
              className={k < i ? 'done' : k === i ? (playing && shown ? 'run' : 'on') : ''}
              style={k === i ? { animationDuration: `${SLIDE_MS}ms` } : undefined}
            />
          ))}
        </div>
        <div className="st-slide" key={`${m}-${i}`} aria-live="polite">
          <span className="kicker">{s.kicker}</span>
          <div className="st-big">{s.big}</div>
          <p className="st-lead">{s.text}</p>
          {s.extra}
        </div>
        <div className="st-controls">
          <button
            className="icon"
            onClick={() => setI(Math.max(0, i - 1))}
            disabled={i === 0}
            aria-label="Anterior"
          >
            <ChevronLeft size={I} />
          </button>
          {i >= lastI ? (
            <button
              className="btn"
              onClick={() => {
                setI(0)
                setPlaying(true)
              }}
            >
              <RotateCcw size={I} />
              Repetir
            </button>
          ) : (
            <button className="btn" onClick={() => setPlaying(!playing)}>
              {playing ? (
                <>
                  <Pause size={I} />
                  Pausar
                </>
              ) : (
                <>
                  <Play size={I} />
                  Reanudar
                </>
              )}
            </button>
          )}
          <button
            className="icon"
            onClick={() => setI(Math.min(lastI, i + 1))}
            disabled={i >= lastI}
            aria-label="Siguiente"
          >
            <ChevronRight size={I} />
          </button>
          <span className="small muted">
            {i + 1}/{slides.length}
          </span>
          <button className="btn dark" onClick={close}>
            <X size={I} />
            Cerrar
          </button>
        </div>
      </div>
      <div className="between wrap mt">
        <button className="btn" disabled={idx >= months.length - 1} onClick={() => change(months[idx + 1])}>
          <ChevronLeft size={I} />
          Mes anterior
        </button>
        <button className="btn" disabled={idx <= 0} onClick={() => change(months[idx - 1])}>
          Mes siguiente
          <ChevronRight size={I} />
        </button>
      </div>
    </section>
  )
}

function buildSlides(s: MonthSummary) {
  const list: { kicker: string; big: string; text: string; extra?: ReactNode }[] = []
  list.push({
    kicker: s.label,
    big: `${s.sessions} ${s.sessions === 1 ? 'sesión' : 'sesiones'}`,
    text: `${s.strength} de fuerza y ${s.cardio} de cardio repartidas en ${s.days} ${s.days === 1 ? 'día' : 'días'}.`,
  })
  list.push({
    kicker: 'Tiempo en marcha',
    big: hm(s.minutes),
    text: s.km ? `Incluye ${num(s.km)} km de cardio.` : 'Todo el tiempo registrado entre entrada y salida.',
  })
  list.push({
    kicker: 'Tonelaje',
    big: tons(s.tonnage),
    text: s.top
      ? `Tu ejercicio de mayor volumen fue ${s.top.name}, con ${tons(s.top.volume)}.`
      : 'Este mes no hubo series de fuerza con carga.',
  })
  list.push({
    kicker: 'Marcas',
    big: s.prs.length ? `${s.prs.length} ${s.prs.length === 1 ? 'récord' : 'récords'}` : 'Sin récords',
    text: s.prs.length
      ? 'Máximos estimados por encima de todo tu histórico anterior.'
      : 'Ningún máximo estimado superó tu histórico. Base para el próximo mes.',
    extra: s.prs.length ? (
      <ul className="st-rows">
        {s.prs.slice(0, 5).map((p) => (
          <li key={p.key}>
            <span>{p.name}</span>
            <span className="small">
              <strong>{num(p.e1rm)} kg</strong>{' '}
              <span className="muted">
                antes {num(p.previous)} · {short(p.date)}
              </span>
            </span>
          </li>
        ))}
      </ul>
    ) : undefined,
  })
  list.push({
    kicker: 'Semanas',
    big: `${s.goalWeeks}/${s.weeks.length}`,
    text: `Semanas que alcanzaron la meta de ${s.goal} días de fuerza. ${s.activeWeeks} con alguna actividad.`,
    extra: (
      <div className="st-weeks">
        {s.weeks.map((w) => (
          <span
            key={w.monday}
            className={w.met ? 'met' : w.active ? 'active' : ''}
            title={`Semana del ${short(w.monday)}: ${w.days} días`}
          >
            <b>{w.days}</b>
            <small>{short(w.monday)}</small>
          </span>
        ))}
      </div>
    ),
  })
  list.push({
    kicker: 'Continuidad',
    big: `${s.streak} días de racha`,
    text: s.protections
      ? `Al cierre del mes. ${s.protections} ${s.protections === 1 ? 'día protegido' : 'días protegidos'} sostuvieron la cadena.`
      : 'Al cierre del mes, sin días protegidos.',
  })
  return list
}

/* utilidades expuestas para pruebas */
export const _test = { diffDays }
