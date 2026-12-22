import { personal } from './repository'
import { useState } from 'react'
import {
  ArrowRight,
  ArrowUpRight,
  CalendarDays,
  ChevronRight,
  Clock3,
  Dumbbell,
  Flame,
  HeartPulse,
  Import,
  Layers3,
  Play,
  ShieldPlus,
  Trophy,
  Check,
  ChartNoAxesCombined,
  ShieldCheck,
  ChevronDown,
  Activity,
  Timer,
} from 'lucide-react'
import {
  type RoutineProps,
  type Workout,
  type Routine,
  today,
  add,
  monday,
  weekday,
  days,
  fmt,
  goal,
  num,
  estimate,
  weekIndex,
  sorted,
  volume,
  tonnage,
  muscles,
} from './model'
import { strength, weekStats, streak, pending } from './metrics'
import { Modal, Empty } from './ui'
import { torso } from './photos'
import { SingleImport } from './routines'
import { Chart } from './chart'
import { WorkoutRow } from './History'
import './home.css'
type HomeProps = RoutineProps & {
  resume: () => void
  open: (w: Workout) => void
  protect: (date: string) => void
  create: () => void
  free: () => void
}
export function Home(props: HomeProps) {
  const { data, go, start, resume, free, open, protect } = props
  const { workouts, profile, draft, plan } = data
  const day = today(),
    mon = monday(),
    i = weekday(day)
  const current = plan.weeks[weekIndex(plan)]
  const options = pending(data)
  const [choice, choose] = useState(-1)
  const selected = options.find((o) => o.d === choice) ?? options[0]
  const unscheduled = !plan.weeks.some((w) => w.days.some(Boolean))
  const routine = selected?.routine ?? (unscheduled ? data.routines.at(-1) : undefined)
  const onboarding = !draft?.moves.length && !data.routines.length
  const active = draft?.moves.length ? draft : undefined
  const feature = active ?? routine
  const { dates, protectedDates, lifts, load, hard } = weekStats(data, mon)
  const base = [1, 2, 3, 4].reduce((n, j) => n + weekStats(data, add(mon, -7 * j)).load, 0) / 4
  const ratio = base ? load / base : null
  const level = ratio == null ? 'Sin base' : ratio < 0.8 ? 'En descenso' : ratio > 1.5 ? 'Alta' : 'Estable'
  const target = goal(profile),
    percent = Math.min(100, Math.round((100 * lifts.length) / target))
  const chain = streak(data)
  const [sheet, show] = useState('')
  const [detail, view] = useState<Routine>()
  const [range, period] = useState(30)
  const [mode, setMode] = useState('Volumen')
  const [date, setDate] = useState(day)
  const latest = sorted(workouts)
  const recent = strength(latest).filter((w) => w.date >= add(day, 1 - range) && w.date <= day)
  const total = recent.reduce((n, w) => n + volume(w), 0)
  const prev = strength(workouts)
    .filter((w) => w.date >= add(day, 1 - 2 * range) && w.date <= add(day, -range))
    .reduce((n, w) => n + volume(w), 0)
  const diff = prev ? (total / prev - 1) * 100 : null
  const distribution = Array.from(
    new Set([...muscles, ...recent.flatMap((w) => w.moves.map((m) => m.exercise.muscle))]),
  )
    .map((name) => ({
      name,
      v: recent
        .flatMap((w) => w.moves)
        .filter((m) => m.exercise.muscle === name)
        .flatMap((m) => m.sets)
        .reduce((n, s) => n + tonnage(s), 0),
    }))
    .sort((a, b) => b.v - a.v)
  const dayRoutine = data.routines.find((r) => r.id === current.days[weekday(date)])
  const act = () => (onboarding ? props.create() : active ? resume() : routine ? start(routine) : free())
  const dayOfMonth = Number(day.slice(-2))
  const firstWeek =
    dayOfMonth <= 7 && workouts.some((w) => w.date.slice(0, 7) === add(day, -dayOfMonth).slice(0, 7))
  return (
    <div className="home">
      <header className="between home-head">
        <div>
          <div className="kicker dateline">
            {fmt(day, { weekday: 'long', day: 'numeric', month: 'long' })}
          </div>
          <h1>
            {profile.name === 'Mi perfil' ? 'Mi entreno' : 'Hola, ' + profile.name.split(' ')[0]}
            <span>.</span>
          </h1>
        </div>
        {personal && onboarding && !workouts.length ? (
          <a className="demo-open" href="?demo#home" target="_blank" rel="noopener">
            Ver ejemplo <ArrowUpRight aria-hidden />
          </a>
        ) : (
          <button className="streak" onClick={() => show('streak')}>
            <Flame fill="currentColor" />
            <b>{chain}</b> {chain === 1 ? 'día' : 'días'} de racha
            <ChevronRight />
          </button>
        )}
      </header>
      {plan.pending && (
        <button className="notice" onClick={() => go('plan')}>
          Cambio de plan previsto para el {fmt(plan.pending.from)} <ChevronRight />
        </button>
      )}
      {firstWeek && (
        <button className="notice" onClick={() => go('monthly')}>
          Tu resumen de {fmt(add(day, -dayOfMonth), { month: 'long' })}
          <ArrowRight />
        </button>
      )}
      <div className="home-grid">
        <div className="today-group">
          <section className="hero" style={{ backgroundImage: 'url(' + torso + ')' }}>
            <div className="hero-tint" />
            <div className="hero-content">
              <div className="kicker hero-kicker">
                <span />
                {active
                  ? 'En curso · ' + active.start
                  : onboarding
                    ? 'Mis rutinas'
                    : routine && !selected
                      ? 'Última rutina'
                      : routine && selected
                        ? selected.d === i
                          ? 'Rutina de hoy'
                          : 'Pendiente del ' + days[selected.d]
                        : current.days[i]
                          ? 'Rutina completada'
                          : 'Día de descanso'}
                {current.deload ? ' · Descarga' : ''}
              </div>
              <h2 className={onboarding || (feature && feature.name.length > 13) ? 'shrink' : ''}>
                {onboarding ? 'Tu primera rutina' : feature?.name || 'Sesión libre'}
              </h2>
              {feature ? (
                <div className="hero-meta">
                  <span>
                    <Dumbbell />
                    {feature.moves.length} {feature.moves.length === 1 ? 'ejercicio' : 'ejercicios'}
                  </span>
                  <span>
                    <Layers3 />
                    {feature.moves.flatMap((m) => m.sets).length}{' '}
                    {feature.moves.flatMap((m) => m.sets).length === 1 ? 'serie' : 'series'}
                  </span>
                  {!active && routine && (
                    <span>
                      <Clock3 />~{estimate(routine)} min
                    </span>
                  )}
                </div>
              ) : (
                <p>
                  {onboarding
                    ? 'Elige los ejercicios y define tus series.'
                    : 'Elige tus ejercicios al empezar.'}
                </p>
              )}
              <div className="hero-buttons">
                <button className="btn primary" onClick={act}>
                  <Play fill="currentColor" />
                  {onboarding ? 'Crear rutina' : active ? 'Continuar sesión' : 'Empezar sesión'}
                </button>
                {onboarding ? (
                  <button className="hero-sub" onClick={() => go('library')}>
                    Biblioteca <ArrowUpRight />
                  </button>
                ) : options.length > 1 && !active ? (
                  <button className="hero-sub" onClick={() => show('select')}>
                    Elegir rutina <ChevronDown />
                  </button>
                ) : routine && !active ? (
                  <button className="hero-sub" onClick={() => view(routine)}>
                    Ver rutina <ArrowUpRight />
                  </button>
                ) : (
                  <button className="hero-sub" onClick={() => go('routines')}>
                    Rutinas <ArrowUpRight />
                  </button>
                )}
              </div>
            </div>
          </section>
          <div className="quick">
            <button onClick={free}>
              <Dumbbell />{' '}
              <span>
                <span className="long">Entreno </span>libre
              </span>
            </button>
            <button onClick={() => go('cardio')}>
              <HeartPulse />
              Cardio
            </button>
            <button onClick={() => show('import')}>
              <Import />
              <span>
                Importar<span className="long"> JSON</span>
              </span>
            </button>
          </div>
        </div>
        <section className="week-box home-block">
          <div className="between">
            <h2>Esta semana</h2>
            <button className="text-action" onClick={() => go('plan')}>
              <CalendarDays /> Ver plan <ChevronRight />
            </button>
          </div>
          <div className="week-row">
            {days.map((label, j) => {
              const dt = add(mon, j),
                done = dates.has(dt),
                safe = protectedDates.has(dt)
              return (
                <button
                  key={j}
                  className={
                    (done ? 'done ' : safe ? 'safe ' : '') +
                    (j === i ? 'today ' : '') +
                    (current.days[j] ? 'scheduled' : '')
                  }
                  aria-label={
                    done || safe
                      ? label + ' ' + Number(dt.slice(-2)) + (done ? ', completado' : ', protegido')
                      : undefined
                  }
                  aria-description={fmt(dt, { dateStyle: 'full' })}
                  onClick={() => {
                    setDate(dt)
                    show('day')
                  }}
                >
                  {['L', 'M', 'X', 'J', 'V', 'S', 'D'][j]}
                  <b>{done ? <Check /> : safe ? <ShieldCheck /> : Number(dt.slice(-2))}</b>
                </button>
              )
            })}
          </div>
          <div>
            <div className="between baseline">
              <div className="session-count">
                {lifts.length}
                <small> / {target}</small> <span>sesiones</span>
              </div>
              <b className="percent">{percent} %</b>
            </div>
            <div
              className="progress-track"
              role="progressbar"
              aria-label="Consistencia"
              aria-valuenow={percent}
              aria-valuemin={0}
              aria-valuemax={100}
            >
              <div style={{ width: percent + '%' }} />
            </div>
          </div>
          <div className="week-bottom">
            <button onClick={() => show('load')}>
              <span>
                <Activity />
                Carga semanal
              </span>
              <b>{num(load, 0)}</b>
              <small>{level}</small>
            </button>
            <button onClick={() => show('load')}>
              <span>
                <Layers3 />
                Series efectivas
              </span>
              <b>{hard}</b>
              <small>RPE ≥ 8</small>
            </button>
          </div>
        </section>
        <section className="home-block home-chart">
          <div className="between wrap">
            <h2>Rendimiento</h2>
            <label className="period">
              {range} días
              <ChevronDown />
              <select
                aria-label="Periodo de rendimiento"
                value={range}
                onChange={(e) => period(+e.target.value)}
              >
                {[7, 30, 90].map((t) => (
                  <option key={t} value={t}>
                    {t} días
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="switcher">
            {['Volumen', 'Grupos musculares'].map((m) => (
              <button key={m} aria-pressed={mode === m} onClick={() => setMode(m)}>
                {m}
              </button>
            ))}
          </div>
          {mode === 'Volumen' ? (
            <>
              <div className="row wrap baseline">
                <strong className="big-number">
                  {num(total, 0)} <small>kg</small>
                </strong>
                {diff != null && (
                  <span className={'diff ' + (diff >= 0 ? 'success' : 'muted')}>
                    {diff >= 0 ? '↗ +' : '↘ '}
                    {num(diff)} %
                  </span>
                )}
                <small className="muted">
                  {diff !== null ? 'vs. periodo anterior' : 'en ' + recent.length + ' sesiones'}
                </small>
              </div>
              <Chart
                points={recent.toReversed().map((w) => ({ date: w.date, y: volume(w) }))}
                unit="kg"
                zero
              />
            </>
          ) : !total ? (
            <Empty title="Sin volumen registrado" />
          ) : (
            <div className="stack">
              {distribution.map(({ name, v }) => (
                <div key={name}>
                  <div className="between small">
                    <b>{name}</b>
                    <span>
                      {num(v, 0)} kg · {num((100 * v) / total, 0)} %
                    </span>
                  </div>
                  <div className="progress-track">
                    <div style={{ width: (100 * v) / total + '%' }} />
                  </div>
                </div>
              ))}
            </div>
          )}
          <button className="text-action" onClick={() => go('stats')}>
            <ChartNoAxesCombined /> Ver estadísticas <ArrowRight />
          </button>
        </section>
        <section className="home-block home-recent">
          <div className="between">
            <h2>Actividad reciente</h2>
            <button className="text-action" onClick={() => go('history')}>
              Ver todo <ChevronRight />
            </button>
          </div>
          <div className="line-list">
            {latest.slice(0, 4).map((w) => (
              <WorkoutRow key={w.id} item={w} onClick={() => open(w)} />
            ))}
          </div>
          {!latest.length && <Empty title="Aún no hay sesiones">Tus registros aparecerán aquí.</Empty>}
        </section>
      </div>
      <div className="row wrap home-footer">
        <button className="btn" onClick={() => protect(day)}>
          <ShieldPlus /> Proteger un día
        </button>
        <button className="btn" onClick={() => go('achievements')}>
          <Trophy /> Logros
        </button>
      </div>
      {sheet === 'import' && (
        <SingleImport
          {...props}
          start={(r, once) => {
            show('')
            start(r, once)
          }}
          onClose={() => show('')}
        />
      )}
      {sheet === 'select' && (
        <Modal title="Rutinas pendientes" onClose={() => show('')}>
          <div className="line-list">
            {options.map((o) => (
              <button
                className="line-item"
                key={o.d}
                onClick={() => {
                  choose(o.d)
                  show('')
                  view(o.routine)
                }}
              >
                <span>
                  {days[o.d]} · {o.routine.name}
                </span>
                <ChevronRight />
              </button>
            ))}
          </div>
        </Modal>
      )}
      {detail && (
        <Modal title={detail.name} onClose={() => view(undefined)}>
          <div className="row muted">
            <Timer />
            {estimate(detail)} min estimados
          </div>
          <div className="line-list">
            {detail.moves.map((m, j) => (
              <div className="line-item" key={j}>
                <b>{m.exercise.name}</b>
                <span className="small">{m.sets.length} series</span>
              </div>
            ))}
          </div>
          <button
            className="btn primary mt"
            onClick={() => {
              view(undefined)
              start(detail)
            }}
          >
            Empezar sesión
            <ArrowRight />
          </button>
        </Modal>
      )}
      {sheet === 'day' && (
        <Modal title={fmt(date, { weekday: 'long', day: 'numeric', month: 'long' })} onClose={() => show('')}>
          <div className="stack">
            {dayRoutine ? (
              <button
                className="line-item"
                onClick={() => {
                  show('')
                  view(dayRoutine)
                }}
              >
                Plan · {dayRoutine.name}
                <ChevronRight />
              </button>
            ) : (
              <p>Día sin rutina programada</p>
            )}
            {latest
              .filter((w) => w.date === date)
              .map((w) => (
                <WorkoutRow
                  key={w.id}
                  item={w}
                  onClick={() => {
                    show('')
                    open(w)
                  }}
                />
              ))}
            <button
              className="btn"
              onClick={() => {
                show('')
                protect(date)
              }}
            >
              <ShieldPlus />
              {data.protections.some((p) => p.date === date) ? 'Editar protección' : 'Proteger este día'}
            </button>
          </div>
        </Modal>
      )}
      {sheet === 'streak' && (
        <Modal title={'Racha de ' + chain + ' días'} onClose={() => show('')}>
          <div className="stack">
            <p>
              La racha suma los días distintos de fuerza de las semanas en las que cumples la meta. El cardio
              cuenta para la carga.
            </p>
            <p>
              Esta semana llevas {dates.size} de {Math.max(0, target - protectedDates.size)} días necesarios.
              Cada protección aplicable reduce la meta semanal en un día.
            </p>
            <button
              className="btn"
              onClick={() => {
                show('')
                protect(day)
              }}
            >
              <ShieldPlus /> Proteger un día
            </button>
            <button
              className="btn dark"
              onClick={() => {
                show('')
                go('achievements')
              }}
            >
              <Trophy /> Ver logros
            </button>
          </div>
        </Modal>
      )}
      {sheet === 'load' && (
        <Modal title="Carga y esfuerzo" onClose={() => show('')}>
          <div className="stack">
            <p>
              La carga suma los minutos de cada sesión multiplicados por su RPE medio. Si falta un dato usamos
              60 minutos o RPE 7.
            </p>
            <b>
              {num(load, 0)} esta semana · {num(base, 0)} de media en las cuatro anteriores
            </b>
            <p>
              {ratio === null ? 'Aún no hay referencia.' : num(ratio, 2) + ' × · ' + level}. Por debajo de 0,8
              la carga baja y por encima de 1,5 es alta.
            </p>
            <p>{hard} series con esfuerzo de 8 o más, sin calentamientos.</p>
          </div>
        </Modal>
      )}
    </div>
  )
}
