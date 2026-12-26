/**
 * Sincronización con aether-backend.
 *
 * La app trabaja siempre sobre su copia local (Data). Cada cambio se compara con el anterior y
 * deja en una cola persistente la clave de lo que cambió (`workout:<id>`, `plan`, `settings`…).
 * Al enviar se lee el estado del momento, así que varios cambios seguidos del mismo elemento
 * viajan en una sola petición. Sin conexión la cola espera; al volver se envía en orden
 * (ejercicios → rutinas → plantillas → plan → entrenos → peso → justificantes → ajustes).
 *
 * Si una sesión o rutina cambió también en otro sitio, no se pisa: quedan las dos en `conflicts`
 * hasta que la persona elige (ZENITH-SIN-CONEXION-1).
 *
 * Al leer del backend, lo que aún tiene un envío pendiente se conserva tal cual está en el dispositivo.
 */
import { type Data, type Routine, type Workout, uid } from '../model'
import { computeAchievements, levels } from '../stat-logic'
import { api, allPages, ApiError, errorMessage, isNetworkError } from './client'
import { zenithRemoved } from './session'
import {
  type Row,
  ExerciseIndex,
  cardioToApi,
  customFromApi,
  customToApi,
  cycleToApi,
  historyFromApi,
  isUuid,
  planFromApi,
  profileFromApi,
  protectionFromApi,
  protectionToApi,
  routineFromApi,
  routineToApi,
  settingsToApi,
  strengthToApi,
  templateFromApi,
  templateToApi,
  weightFromApi,
  weightToApi,
  workoutFromApi,
} from './mappers'

export type Kind =
  | 'exercise'
  | 'routine'
  | 'template'
  | 'plan'
  | 'workout'
  | 'weight'
  | 'protection'
  | 'creatine'
  | 'settings'
  | 'name'
  | 'seen'
const ORDER: Kind[] = [
  'exercise',
  'routine',
  'template',
  'plan',
  'workout',
  'weight',
  'protection',
  'creatine',
  'settings',
  'name',
  'seen',
]
type Collection = 'custom' | 'routines' | 'templates' | 'workouts' | 'weights' | 'protections'
const COLLECTIONS: [Collection, Kind][] = [
  ['custom', 'exercise'],
  ['routines', 'routine'],
  ['templates', 'template'],
  ['workouts', 'workout'],
  ['weights', 'weight'],
  ['protections', 'protection'],
]
const kindOf = (key: string) => key.split(':')[0] as Kind
const idOf = (key: string) => key.slice(key.indexOf(':') + 1)

export interface Failure {
  key: string
  label: string
  message: string
  attempts: number
}
/** Sesión o rutina cambiada aquí y en otro sitio: la de aquí sigue en los datos, la otra va en `theirs`. */
export interface Conflict {
  key: string
  version: number
  theirs: Workout | Routine
}
class Clash extends Error {
  conflict: Conflict
  constructor(conflict: Conflict) {
    super('Cambiado en otro sitio.')
    this.conflict = conflict
  }
}
export interface SyncState {
  /** Claves con cambios sin confirmar por el backend. */
  ops: string[]
  /** Versión conocida en el servidor (entrenos y rutinas) o 0 si existe sin versión. */
  known: Record<string, number>
  /** Fecha con la que el servidor guarda cada pesaje o justificante (su clave en la API). */
  dates: Record<string, string>
  /** Claves de ejercicios de la app que el backend no conoce → UUID del ejercicio propio creado. */
  aliases: Record<string, string>
  failed: Failure[]
  conflicts: Conflict[]
  attempts: Record<string, number>
  pulledAt?: string
}
export const emptySync = (): SyncState => ({ ops: [], known: {}, dates: {}, aliases: {}, failed: [], conflicts: [], attempts: {} })

const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b)

/** Claves que cambian entre dos estados de la app. */
export function changes(prev: Data, next: Data): string[] {
  const out: string[] = []
  for (const [col, kind] of COLLECTIONS) {
    const before = new Map((prev[col] as { id: string }[]).map((x) => [x.id, x]))
    const after = new Map((next[col] as { id: string }[]).map((x) => [x.id, x]))
    for (const [id, item] of after) if (!same(before.get(id), item)) out.push(`${kind}:${id}`)
    for (const id of before.keys()) if (!after.has(id)) out.push(`${kind}:${id}`)
  }
  // La creatina se identifica por el día, no por un id.
  const days = (d: Data) => new Map((d.creatine ?? []).map((x) => [x.date, x]))
  const [was, is] = [days(prev), days(next)]
  for (const date of new Set([...was.keys(), ...is.keys()]))
    if (!same(was.get(date), is.get(date))) out.push(`creatine:${date}`)
  const pick = ({ plan }: Data) => ({ weeks: plan.weeks, start: plan.start, manual: plan.manual, pending: plan.pending })
  if (!same(pick(prev), pick(next))) out.push('plan')
  const settings = ({ profile, favorites, reportConfigs }: Data) => {
    const { name: _n, legacyWeight: _l, weekly: _w, monthly: _m, ...rest } = profile
    return { rest, favorites, reportConfigs }
  }
  if (!same(settings(prev), settings(next))) out.push('settings')
  if (prev.profile.name !== next.profile.name) out.push('name')
  if (!same(prev.seen, next.seen)) out.push('seen')
  return out
}

/** UUID estable a partir de un texto (el mismo id antiguo da siempre el mismo UUID). */
export function stableUuid(text: string) {
  const h = [0x811c9dc5, 0x01000193, 0x9e3779b9, 0x85ebca6b].map((seed) => {
    let x = seed
    for (let i = 0; i < text.length; i++) x = Math.imul(x ^ text.charCodeAt(i), 0x5bd1e995) ^ (x >>> 15)
    return (x >>> 0).toString(16).padStart(8, '0')
  })
  const hex = h.join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-8${hex.slice(13, 16)}-${((parseInt(hex[16], 16) & 3) | 8).toString(16)}${hex.slice(17, 20)}-${hex.slice(20, 32)}`
}

/**
 * El backend solo admite UUID. Los datos de la demo o de copias antiguas pueden traer otros ids:
 * se sustituyen por UUID estables y se actualizan todas sus referencias (plan, plantillas, sesiones).
 */
export function normalizeIds(data: Data): Data {
  const map = new Map<string, string>()
  const fix = <T extends { id: string }>(list: T[], kind: string) =>
    list.map((x) => {
      if (isUuid(x.id)) return x
      const id = stableUuid(kind + ':' + x.id)
      map.set(kind + ':' + x.id, id)
      return { ...x, id }
    })
  const routines = fix(data.routines, 'routine')
  const custom = fix(data.custom, 'exercise')
  const workouts = fix(data.workouts, 'workout')
  const templates = fix(data.templates, 'template')
  const weights = fix(data.weights, 'weight')
  const protections = fix(data.protections, 'protection')
  if (!map.size) return data
  const r = (id: string | null | undefined) => (id ? (map.get('routine:' + id) ?? id) : id)
  const ex = <T extends { id: string }>(e: T): T => (map.has('exercise:' + e.id) ? { ...e, id: map.get('exercise:' + e.id)! } : e)
  const moves = (list: Workout['moves']) =>
    list.map((m) => ({ ...m, exercise: ex(m.exercise), ...(m.alternatives ? { alternatives: m.alternatives.map(ex) } : {}) }))
  const cycle = <C extends { weeks: { days: (string | null)[]; deload: boolean }[] }>(c: C): C => ({
    ...c,
    weeks: c.weeks.map((w) => ({ ...w, days: w.days.map((d) => r(d) ?? null) })),
  })
  return {
    ...data,
    custom,
    weights,
    protections,
    routines: routines.map((x) => ({ ...x, moves: moves(x.moves) })),
    workouts: workouts.map((w) => ({ ...w, routineId: r(w.routineId) ?? undefined, moves: moves(w.moves) })),
    templates: templates.map((t) => ({ ...t, cycle: cycle(t.cycle) })),
    plan: { ...cycle(data.plan), ...(data.plan.pending ? { pending: { ...data.plan.pending, cycle: cycle(data.plan.pending.cycle) } } : {}) },
    favorites: data.favorites?.map((f) => map.get('exercise:' + f) ?? f),
  }
}

export function enqueue(state: SyncState, keys: string[]): SyncState {
  if (!keys.length) return state
  const ops = [...state.ops.filter((k) => !keys.includes(k)), ...keys]
  return {
    ...state,
    ops,
    failed: state.failed.filter((f) => !keys.includes(f.key)),
    conflicts: state.conflicts.filter((c) => !keys.includes(c.key)),
  }
}

const rank = (key: string) => ORDER.indexOf(kindOf(key))

function label(key: string, data: Data) {
  const id = idOf(key)
  switch (kindOf(key)) {
    case 'workout': {
      const w = data.workouts.find((x) => x.id === id)
      return w ? `Sesión «${w.name}» · ${w.date}` : 'Sesión borrada'
    }
    case 'routine':
      return `Rutina «${data.routines.find((x) => x.id === id)?.name ?? 'borrada'}»`
    case 'exercise':
      return `Ejercicio «${data.custom.find((x) => x.id === id)?.name ?? 'borrado'}»`
    case 'template':
      return `Plantilla «${data.templates.find((x) => x.id === id)?.name ?? 'borrada'}»`
    case 'weight':
      return `Peso del ${data.weights.find((x) => x.id === id)?.date ?? 'día borrado'}`
    case 'protection':
      return `Día protegido ${data.protections.find((x) => x.id === id)?.date ?? 'borrado'}`
    case 'creatine':
      return `Creatina del ${id}`
    case 'plan':
      return 'Plan semanal'
    case 'seen':
      return 'Logros vistos'
    default:
      return 'Perfil y ajustes'
  }
}

/** Lo que el backend sabe de la cuenta, ya en la forma de la app. */
export interface Snapshot {
  data: Partial<Data>
  known: Record<string, number>
  dates: Record<string, string>
  exercises: Row[]
}

export type Resource =
  | 'settings'
  | 'exercises'
  | 'routines'
  | 'workouts'
  | 'body_weight'
  | 'streak_protections'
  | 'creatine'
  | 'plan'
  | 'plan_templates'
  | 'achievements'
export const RESOURCES: Resource[] = [
  'settings',
  'exercises',
  'routines',
  'workouts',
  'body_weight',
  'streak_protections',
  'creatine',
  'plan',
  'plan_templates',
  'achievements',
]

export class Remote {
  state: SyncState
  index = new ExerciseIndex()
  private storageKey: string
  private flushing: Promise<boolean> | null = null
  private again = false
  /** Claves cambiadas mientras se envían: hay que volver a enviarlas. */
  private changed = new Set<string>()
  /** Claves pendientes o cambiadas desde que empezó la última lectura: lo leído puede ser anterior. */
  private touched = new Set<string>()
  /** Lo ya enviado de cada clave sin respuesta: si es lo que hay en el servidor, el cambio es nuestro. */
  private tried = new Map<string, Set<string>>()
  /** Sesiones borradas aquí que siguen, porque se habían cambiado en otro sitio. */
  private restored: Workout[] = []
  private listeners = new Set<() => void>()

  constructor(
    readonly userId: string,
    readonly userName: string,
    private read: () => Data,
  ) {
    this.storageKey = `zenith-fit.sync.${userId}`
    try {
      this.state = { ...emptySync(), ...JSON.parse(localStorage.getItem(this.storageKey) || '{}') }
      // Claves de ids antiguos (no UUID): normalizeIds les da el mismo UUID estable.
      const fix = (key: string) => {
        const kind = kindOf(key)
        const id = idOf(key)
        return key.includes(':') && !isUuid(id) && COLLECTIONS.some(([, k]) => k === kind)
          ? `${kind}:${stableUuid(kind + ':' + id)}`
          : key
      }
      this.state.ops = [...new Set(this.state.ops.map(fix))]
    } catch {
      this.state = emptySync()
    }
    // Otra pestaña de la misma cuenta: comparten la copia local, así que también la cola.
    globalThis.window?.addEventListener('storage', (e) => {
      if (e.key !== this.storageKey) return
      this.state = { ...emptySync(), ...JSON.parse(e.newValue || '{}') }
      this.state.ops.forEach((key) => this.touched.add(key))
      this.listeners.forEach((fn) => fn())
    })
  }

  subscribe(fn: () => void) {
    this.listeners.add(fn)
    return () => {
      this.listeners.delete(fn)
    }
  }
  private save(state: SyncState) {
    this.state = state
    try {
      localStorage.setItem(this.storageKey, JSON.stringify(state))
    } catch {
      /* Sin espacio: la cola sigue en memoria. */
    }
    this.listeners.forEach((fn) => fn())
  }

  get pending() {
    return this.state.ops.length
  }
  /** Cambios que se perderían al borrar los datos del dispositivo. */
  get unsent() {
    return this.state.ops.length + this.state.conflicts.length + this.state.failed.length
  }
  pendingLabels() {
    const data = this.read()
    return this.state.ops.map((key) => ({ key, label: label(key, data), attempts: this.state.attempts[key] || 0 }))
  }

  /** Apunta lo que cambió entre dos estados y lo envía en segundo plano. */
  track(prev: Data, next: Data) {
    const keys = changes(prev, next)
    if (!keys.length) return
    keys.forEach((key) => {
      this.changed.add(key)
      this.touched.add(key)
    })
    this.save(enqueue(this.state, keys))
    void this.flush()
  }

  clear() {
    localStorage.removeItem(this.storageKey)
    this.state = emptySync()
  }

  /** Envía la cola. Devuelve true si quedó vacía. */
  flush(): Promise<boolean> {
    if (this.flushing) {
      this.again = true
      return this.flushing
    }
    this.flushing = (async () => {
      try {
        do {
          this.again = false
          // Si mientras tanto se pidió otro envío (p. ej. acaba de volver la red), se intenta otra vez.
          if (!(await this.drain()) && !this.again) return false
        } while (this.again)
        return !this.state.ops.length
      } finally {
        this.flushing = null
      }
    })()
    return this.flushing
  }

  private async loadExercises() {
    this.index = new ExerciseIndex(await allPages<Row>('/zenith/exercises'))
  }

  private async drain(): Promise<boolean> {
    if (!this.state.ops.length) return true
    // Sin el catálogo del backend no se puede saber qué ejercicios existen ya allí.
    if (!this.index.byId.size) {
      try {
        await this.loadExercises()
      } catch {
        return false
      }
    }
    const ops = [...this.state.ops].sort((a, b) => rank(a) - rank(b))
    for (const key of ops) {
      if (!this.state.ops.includes(key)) continue
      this.changed.delete(key)
      try {
        await this.send(key)
        const { [key]: _a, ...attempts } = this.state.attempts
        const ops = this.changed.has(key) ? this.state.ops : this.state.ops.filter((k) => k !== key)
        this.save({ ...this.state, ops, attempts })
      } catch (error) {
        if (error instanceof Clash) {
          this.save({
            ...this.state,
            ops: this.state.ops.filter((k) => k !== key),
            conflicts: [...this.state.conflicts.filter((c) => c.key !== key), error.conflict],
          })
          continue
        }
        const attempts = { ...this.state.attempts, [key]: (this.state.attempts[key] || 0) + 1 }
        const status = error instanceof ApiError ? error.status : 0
        // Sin acceso a Zenith el cambio se queda en la cola, por si se lo devuelven.
        const removed = status === 403 && (await zenithRemoved().catch(() => true))
        if (isNetworkError(error) || removed || [401, 419].includes(status)) {
          this.save({ ...this.state, attempts })
          return false
        }
        // Lo rechazado ya no es lo que hay: se envía lo nuevo.
        if (this.changed.has(key)) {
          this.save({ ...this.state, attempts })
          continue
        }
        // Rechazo del backend (datos no válidos): no se reintenta solo; queda a la vista en Sincronización.
        const failure: Failure = {
          key,
          label: label(key, this.read()),
          message: errorMessage(error, 'El servidor rechazó el cambio.'),
          attempts: attempts[key],
        }
        this.save({
          ...this.state,
          attempts,
          ops: this.state.ops.filter((k) => k !== key),
          failed: [...this.state.failed.filter((f) => f.key !== key), failure],
        })
      }
    }
    return true
  }

  /** Reintenta lo rechazado (p. ej. tras corregirlo). */
  retryFailed() {
    const keys = this.state.failed.map((f) => f.key)
    this.save({ ...enqueue(this.state, keys), failed: [] })
    return this.flush()
  }

  /** Elige una de las dos versiones. Con 'theirs' devuelve la del servidor para guardarla en los datos. */
  resolve(key: string, keep: 'mine' | 'theirs') {
    const conflict = this.state.conflicts.find((c) => c.key === key)
    if (!conflict) return
    const state = {
      ...this.state,
      known: { ...this.state.known, [key]: conflict.version },
      conflicts: this.state.conflicts.filter((c) => c !== conflict),
    }
    this.touched.add(key)
    if (keep === 'theirs') {
      this.save(state)
      return conflict.theirs
    }
    this.changed.add(key)
    this.save(enqueue(state, [key]))
    void this.flush()
  }

  takeRestored() {
    return this.restored.splice(0)
  }

  private known(key: string) {
    return key in this.state.known
  }
  private remember(key: string, version: number | null, date?: string) {
    const known = { ...this.state.known }
    const dates = { ...this.state.dates }
    if (version === null) delete known[key]
    else known[key] = version
    if (date === '') delete dates[key]
    else if (date) dates[key] = date
    this.save({ ...this.state, known, dates })
  }

  /** Crea en el backend los ejercicios que una rutina o sesión usa y aún no existen allí. */
  private async ensureExercises(list: { id: string; name: string; muscle: string; equipment: string }[]) {
    const data = this.read()
    for (const ex of list) {
      if (this.backendId(ex)) continue
      const custom = data.custom.find((c) => c.id === ex.id)
      const id = custom && isUuid(custom.id) ? custom.id : uid()
      const res = await api.post('/zenith/exercises', customToApi({ ...(custom || ex), id } as never, true))
      this.index.add(res.data)
      if (id !== ex.id) this.save({ ...this.state, aliases: { ...this.state.aliases, [ex.id]: id } })
      this.remember(`exercise:${id}`, 0)
    }
  }
  backendId(ex: { id: string }) {
    return this.index.backendId(ex) ?? (this.state.aliases[ex.id] || null)
  }
  private resolver() {
    const index = new ExerciseIndex([...this.index.byId.values()])
    for (const [key, id] of Object.entries(this.state.aliases)) {
      const row = this.index.byId.get(id)
      if (row) index.byKey.set(key, row)
    }
    return index
  }

  private async send(key: string) {
    const data = this.read()
    const id = idOf(key)
    const scale = data.profile.scale
    switch (kindOf(key)) {
      case 'exercise': {
        const ex = data.custom.find((x) => x.id === id)
        if (!ex) {
          if (this.known(key)) await ignore404(() => api.delete(`/zenith/exercises/${id}`))
          this.remember(key, null)
          return
        }
        if (!isUuid(ex.id)) return
        if (this.known(key)) await api.patch(`/zenith/exercises/${id}`, customToApi(ex, false))
        else {
          const res = await api.post('/zenith/exercises', customToApi(ex, true))
          this.index.add(res.data)
        }
        this.remember(key, 0)
        return
      }
      case 'routine': {
        const r = data.routines.find((x) => x.id === id)
        if (!r) {
          if (this.known(key)) await ignore404(() => api.delete(`/zenith/routines/${id}`))
          this.remember(key, null)
          return
        }
        await this.ensureExercises(r.moves.flatMap((m) => [m.exercise, ...(m.alternatives || [])]))
        const res = await this.upsert(
          key,
          (version) =>
            version === undefined
              ? api.post('/zenith/routines', routineToApi(r, this.resolver(), true))
              : api.put(`/zenith/routines/${id}`, routineToApi(r, this.resolver(), false, version)),
          () => api.get(`/zenith/routines/${id}`),
          (row) => (row ? routineFromApi(row, this.index) : r),
          (x) => routineToApi(x, this.resolver(), true),
        )
        this.remember(key, res?.data?.version ?? 1)
        return
      }
      case 'template': {
        const t = data.templates.find((x) => x.id === id)
        if (!t) {
          if (this.known(key)) await ignore404(() => api.delete(`/zenith/plan-templates/${id}`))
          this.remember(key, null)
          return
        }
        const ok = (rid: string) => this.known(`routine:${rid}`)
        if (this.known(key)) await api.put(`/zenith/plan-templates/${id}`, templateToApi(t, ok, false))
        else await api.post('/zenith/plan-templates', templateToApi(t, ok, true))
        this.remember(key, 0)
        return
      }
      case 'plan': {
        const ok = (rid: string) => this.known(`routine:${rid}`)
        const plan = data.plan
        await api.put('/zenith/plan', cycleToApi(plan, ok))
        if (plan.pending) await api.put('/zenith/plan', { ...cycleToApi(plan.pending.cycle, ok), effective_from: plan.pending.from })
        else await ignore404(() => api.delete('/zenith/plan/pending'))
        return
      }
      case 'workout': {
        const w = data.workouts.find((x) => x.id === id)
        if (!w) {
          if (this.known(key))
            await ignore404(async () => {
              const row = (await api.get(`/zenith/workouts/${id}`))?.data
              const version = this.state.known[key]
              if (row && version && row.version !== version) {
                // Se cambió en otro sitio después: se queda (ZENITH-SIN-CONEXION-2).
                this.restored.push(workoutFromApi(row, this.index, scale))
                this.remember(key, row.version)
              } else {
                await api.delete(`/zenith/workouts/${id}`)
                this.remember(key, null)
              }
            }, () => this.remember(key, null))
          else this.remember(key, null)
          return
        }
        if (!isUuid(w.id)) return
        await this.ensureExercises(w.moves.map((m) => m.exercise))
        const res = await this.upsert(
          key,
          (version) => this.workoutRequest(w, scale, version),
          () => api.get(`/zenith/workouts/${id}`),
          (row) => (row ? workoutFromApi(row, this.index, scale) : w),
          (x) =>
            x.cardio
              ? cardioToApi(x, { create: true })
              : strengthToApi(x, this.resolver(), scale, { create: true, knownRoutine: () => false }),
        )
        this.remember(key, res?.data?.version ?? 1)
        return
      }
      case 'weight':
      case 'protection': {
        const isWeight = kindOf(key) === 'weight'
        const item = isWeight ? data.weights.find((x) => x.id === id) : data.protections.find((x) => x.id === id)
        const base = isWeight ? '/zenith/body-weight/' : '/zenith/streak-protections/'
        const old = this.state.dates[key]
        if (old && (!item || item.date !== old)) {
          // Se borra la fecha anterior salvo que otro registro de la app ya ocupe ese día.
          const list = isWeight ? data.weights : data.protections
          if (!list.some((x) => x.id !== id && x.date === old)) await ignore404(() => api.delete(base + old))
          this.remember(key, null, '')
        }
        if (!item) return
        const body = isWeight ? weightToApi(item as never) : protectionToApi(item as never)
        await api.put(base + item.date, body)
        this.remember(key, 0, item.date)
        return
      }
      case 'creatine': {
        const item = data.creatine?.find((x) => x.date === id)
        if (item) await api.put(`/zenith/creatine/${id}`, { time: item.time ?? null })
        else await api.delete(`/zenith/creatine/${id}`)
        return
      }
      case 'settings':
        await api.put('/zenith/settings', settingsToApi(data.profile, data.favorites, data.reportConfigs))
        return
      case 'name': {
        const name = data.profile.name.trim()
        if (name) await api.patch('/account/profile', { name: name.slice(0, 120) })
        return
      }
      case 'seen': {
        const ids = computeAchievements(data).map((a) => a.id)
        const seen = Object.fromEntries(
          (data.seen || []).flatMap((level, i) => (level > 0 && ids[i] ? [[ids[i], level]] : [])),
        )
        await api.put('/zenith/achievements/seen', { seen })
        return
      }
    }
  }

  private workoutRequest(w: Workout, scale: Data['profile']['scale'], version?: number) {
    const create = version === undefined
    if (w.cardio) {
      const body = cardioToApi(w, { create, version })
      return create ? api.post('/zenith/workouts/cardio', body) : api.put(`/zenith/workouts/${w.id}/cardio`, body)
    }
    const body = strengthToApi(w, this.resolver(), scale, {
      create,
      version,
      knownRoutine: (rid) => this.known(`routine:${rid}`),
    })
    return create ? api.post('/zenith/workouts/log', body) : api.put(`/zenith/workouts/${w.id}`, body)
  }

  /**
   * Crea o actualiza. Si cambió en otro sitio y no dice lo mismo, lanza Clash para que se elija.
   * `read` da la versión del servidor (o la local sin argumento) y `body`, lo que se compara.
   */
  private async upsert<T extends Workout | Routine>(
    key: string,
    write: (version?: number) => Promise<Row>,
    reload: () => Promise<Row>,
    read: (row?: Row) => T,
    body: (item: T) => unknown,
  ): Promise<Row> {
    const version = this.known(key) ? this.state.known[key] || 1 : undefined
    const tried = this.tried.get(key) ?? new Set<string>()
    this.tried.set(key, tried.add(JSON.stringify(body(read()))))
    const res = await this.write(key, version, write, reload, (row) => {
      const theirs = read(row)
      if (!tried.has(JSON.stringify(body(theirs)))) throw new Clash({ key, version: row.version, theirs })
    })
    this.tried.delete(key)
    return res
  }
  private async write(
    key: string,
    version: number | undefined,
    write: (version?: number) => Promise<Row>,
    reload: () => Promise<Row>,
    check: (row: Row) => void,
  ): Promise<Row> {
    try {
      const res = await write(version)
      // Un id ya existente devuelve lo guardado sin cambiarlo: se actualiza a continuación.
      if (version === undefined && res?.data?.version) {
        this.remember(key, res.data.version)
        if (res.status === 200) return write(res.data.version)
      }
      return res
    } catch (error) {
      if (!(error instanceof ApiError)) throw error
      if (error.status === 409 || (error.status === 422 && version !== undefined && error.errors?.version)) {
        const fresh = await reload().catch((e) => {
          if (e instanceof ApiError && e.status === 404) return null
          throw e
        })
        if (fresh) {
          check(fresh.data)
          return write(fresh.data.version)
        }
      }
      if ([404, 409].includes(error.status) && version !== undefined) {
        // Ya no existe en el servidor: se vuelve a crear con el mismo id.
        this.remember(key, null)
        return write(undefined)
      }
      throw error
    }
  }

  /** Lee del backend los recursos indicados (todos por defecto). */
  async pull(resources: Resource[] = RESOURCES): Promise<Snapshot> {
    this.touched = new Set(this.state.ops)
    const want = new Set(resources)
    const data: Partial<Data> = {}
    const known: Record<string, number> = {}
    const dates: Record<string, string> = {}
    const local = this.read()
    // Los ejercicios hacen falta para traducir rutinas y sesiones.
    if (want.has('exercises') || want.has('routines') || want.has('workouts') || !this.index.byId.size) {
      await this.loadExercises()
      const rows = [...this.index.byId.values()]
      const own = rows.filter((r) => !r.is_system && r.is_active !== false)
      data.custom = own.map(customFromApi)
      own.forEach((r) => (known[`exercise:${r.id}`] = 0))
    }
    const tasks: Promise<void>[] = []
    let settings: Row | null = null
    if (want.has('settings'))
      tasks.push(
        api.get('/zenith/settings').then((r) => {
          settings = r.data
        }),
      )
    if (want.has('routines'))
      tasks.push(
        allPages<Row>('/zenith/routines', { include: 'slots' }).then((rows) => {
          const active = rows.filter((r) => r.is_active !== false)
          data.routines = active.map((r) => routineFromApi(r, this.index))
          active.forEach((r) => (known[`routine:${r.id}`] = r.version))
        }),
      )
    if (want.has('workouts'))
      tasks.push(
        allPages<Row>('/zenith/workouts', { include: 'exercises', status: 'completed' }).then((rows) => {
          const done = rows.filter((w) => (w.status || 'completed') === 'completed')
          data.workouts = done.map((w) => workoutFromApi(w, this.index, (settings?.effort_scale === 'rir' ? 'RIR' : local.profile.scale)))
          done.forEach((w) => (known[`workout:${w.id}`] = w.version))
        }),
      )
    if (want.has('body_weight'))
      tasks.push(
        allPages<Row>('/zenith/body-weight').then((rows) => {
          data.weights = rows.map(weightFromApi)
          rows.forEach((r) => {
            known[`weight:${r.id}`] = 0
            dates[`weight:${r.id}`] = r.log_date
          })
        }),
      )
    if (want.has('streak_protections'))
      tasks.push(
        allPages<Row>('/zenith/streak-protections').then((rows) => {
          data.protections = rows.map(protectionFromApi)
          rows.forEach((r) => {
            known[`protection:${r.id}`] = 0
            dates[`protection:${r.id}`] = r.date
          })
        }),
      )
    if (want.has('creatine'))
      tasks.push(
        allPages<Row>('/zenith/creatine')
          .then((rows) => {
            data.creatine = rows.map((r) => ({ date: r.date, ...(r.time ? { time: r.time } : {}) }))
          })
          // Un servidor anterior no tiene el registro: el resto se lee igual.
          .catch((e) => {
            if (!(e instanceof ApiError) || e.status !== 404) throw e
          }),
      )
    if (want.has('plan'))
      tasks.push(
        Promise.all([api.get('/zenith/plan'), allPages<Row>('/zenith/plan/versions').catch(() => [] as Row[])]).then(
          ([plan, versions]) => {
            data.plan = planFromApi(plan.data || {})
            data.planHistory = historyFromApi(versions)
          },
        ),
      )
    if (want.has('plan_templates'))
      tasks.push(
        allPages<Row>('/zenith/plan-templates', { include: 'weeks' }).then((rows) => {
          data.templates = rows.map(templateFromApi)
          rows.forEach((r) => (known[`template:${r.id}`] = 0))
        }),
      )
    let seen: Record<string, number> | null | undefined
    if (want.has('achievements'))
      tasks.push(
        api.get('/zenith/achievements/seen').then((r) => {
          seen = r.data?.seen ?? null
        }),
      )
    await Promise.all(tasks)
    if (settings) {
      const s = settings as Row
      data.profile = profileFromApi(s, this.userName, local.profile)
      data.favorites = Array.isArray(s.favorite_exercises) ? s.favorite_exercises : []
      data.reportConfigs = Array.isArray(s.report_configs) ? s.report_configs : []
    }
    if (seen !== undefined) {
      const merged = { ...local, ...data } as Data
      const list = computeAchievements(merged)
      data.seen = seen === null ? levels(merged) : list.map((a) => Math.min(a.level, seen![a.id] ?? 0))
    }
    return { data, known, dates, exercises: [...this.index.byId.values()] }
  }

  /**
   * Junta lo leído con la copia local: manda el servidor salvo en lo que aún tiene un envío pendiente.
   * Devuelve los datos nuevos y actualiza las versiones conocidas.
   */
  merge(local: Data, snap: Snapshot, resources: Resource[] = RESOURCES): Data {
    const pending = new Set([...this.state.ops, ...this.touched, ...[...this.state.failed, ...this.state.conflicts].map((x) => x.key)])
    const out: Data = { ...local }
    for (const [col, kind] of COLLECTIONS) {
      const remote = snap.data[col] as { id: string }[] | undefined
      if (!remote) continue
      const mine = local[col] as { id: string }[]
      const keep = new Map(mine.filter((x) => pending.has(`${kind}:${x.id}`)).map((x) => [x.id, x]))
      const merged = remote.filter((x) => !pending.has(`${kind}:${x.id}`))
      ;(out[col] as unknown) = [...merged, ...keep.values()]
    }
    if (snap.data.creatine) {
      const unsent = (x: { date: string }) => pending.has(`creatine:${x.date}`)
      out.creatine = [...snap.data.creatine.filter((x) => !unsent(x)), ...(local.creatine ?? []).filter(unsent)]
    }
    if (snap.data.plan && !pending.has('plan')) {
      out.plan = snap.data.plan
      out.planHistory = snap.data.planHistory
    }
    if (snap.data.profile && !pending.has('settings')) {
      out.profile = { ...snap.data.profile, name: pending.has('name') ? local.profile.name : snap.data.profile.name }
      out.favorites = snap.data.favorites
      out.reportConfigs = snap.data.reportConfigs
    }
    if (snap.data.seen && !pending.has('seen')) out.seen = snap.data.seen
    // Versiones: las de lo leído sustituyen a las anteriores de esos recursos.
    const prefixes = new Set<string>()
    const map: Record<string, Kind> = {
      exercises: 'exercise',
      routines: 'routine',
      workouts: 'workout',
      body_weight: 'weight',
      streak_protections: 'protection',
      plan_templates: 'template',
    }
    resources.forEach((r) => map[r] && prefixes.add(map[r] + ':'))
    const stale = (k: string) => [...prefixes].some((p) => k.startsWith(p)) && !pending.has(k)
    const known = Object.fromEntries(Object.entries(this.state.known).filter(([k]) => !stale(k)))
    const dates = Object.fromEntries(Object.entries(this.state.dates).filter(([k]) => !stale(k)))
    // De lo que manda este dispositivo se conserva la versión de la que partió: así se ve si cambió en otro sitio.
    const read = <T>(o: Record<string, T>) =>
      Object.fromEntries(Object.entries(o).filter(([k]) => !pending.has(k) || (this.state.ops.includes(k) && !this.known(k))))
    this.save({
      ...this.state,
      known: { ...known, ...read(snap.known) },
      dates: { ...dates, ...read(snap.dates) },
      pulledAt: new Date().toISOString(),
    })
    return out
  }
}

async function ignore404(fn: () => Promise<unknown>, gone?: () => void) {
  try {
    await fn()
  } catch (error) {
    if (!(error instanceof ApiError) || ![404, 410].includes(error.status)) throw error
    gone?.()
  }
}
