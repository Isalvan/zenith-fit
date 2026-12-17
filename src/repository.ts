import { type Data, type Workout, today } from './model'
import { seed } from './seed'
import { levels } from './stat-logic'
export type Problem = 'online' | 'offline' | 'slow' | 'reject' | 'error' | 'update'
export interface Pending {
  workout: Workout
  attempts: number
  failed: boolean
}
export interface Grant {
  id: string
  name: string
  write: boolean
  since: string
  hash?: string
  expires?: string
}
export interface Device {
  pin?: string
  salt?: string
  bio?: boolean
  fails?: number
  until?: number
  read?: boolean
}
export interface Store {
  data: Data
  queue: Pending[]
  device: Device
  grants: Grant[]
  scenario: Problem
}
const query = new URLSearchParams(typeof location === 'undefined' ? '' : location.search)
const env = (import.meta as { env?: Record<string, string | undefined> }).env ?? {}
export const personal = !query.has('demo')
/**
 * - 'api': la cuenta real en aether-backend (por defecto).
 * - 'demo': la cuenta de ejemplo, solo en el navegador (?demo).
 * - 'local': todo en el navegador sin servidor (VITE_DATA_SOURCE=local, para pruebas sin backend).
 */
export const mode: 'api' | 'demo' | 'local' = !personal ? 'demo' : env.VITE_DATA_SOURCE === 'local' ? 'local' : 'api'
let storage = personal ? 'zenith-fit.personal.1' : 'zenith-fit.demo.1'
export let STORAGE = storage
export const AUTH = STORAGE + '-remember'
/** Con la cuenta real, cada usuario tiene su propia copia en el dispositivo. */
export function useAccountStorage(userId: string) {
  storage = STORAGE = 'zenith-fit.api.' + userId
}
export function forgetAccount(userId: string) {
  localStorage.removeItem('zenith-fit.api.' + userId)
  localStorage.removeItem('zenith-fit.sync.' + userId)
}
export const fresh = (empty = false): Store => {
  const data = seed(empty)
  data.seen = levels({ ...data, workouts: data.workouts.slice(12) })
  return { data, queue: [], device: {}, grants: [], scenario: 'online' }
}
export function activate(s: Store): Store {
  const { plan, planHistory = [] } = s.data
  const next = plan.pending
  if (!next || next.from > today()) return s
  return {
    ...s,
    data: {
      ...s.data,
      plan: { id: plan.id, ...next.cycle },
      planHistory: [...planHistory, { from: next.from, cycle: next.cycle }],
    },
  }
}
export function upsert(ws: Workout[], w: Workout) {
  return [w, ...ws.filter((x) => x.id !== w.id)]
}
export function retry(s: Store, manual = false, offline = false): Store {
  let workouts = s.data.workouts
  const queue: Pending[] = []
  for (const item of s.queue) {
    if (item.failed && !manual) {
      queue.push(item)
      continue
    }
    if (offline || s.scenario === 'offline' || s.scenario === 'reject') {
      const attempts = item.attempts + 1
      queue.push({ ...item, attempts, failed: attempts >= 5 || s.scenario === 'reject' })
    } else workouts = upsert(workouts, item.workout)
  }
  return activate({ ...s, queue, data: { ...s.data, workouts } })
}
export function saveLocal(s: Store, w: Workout, editing: boolean, offline: boolean): Store {
  const failed = s.scenario === 'reject'
  const pending = offline || failed || s.scenario === 'offline' || s.scenario === 'slow'
  const queue = s.queue.filter((q) => q.workout.id !== w.id)
  if (pending) queue.push({ workout: w, failed, attempts: failed ? 1 : 0 })
  const data = { ...s.data, workouts: pending ? s.data.workouts : upsert(s.data.workouts, w) }
  if (!editing && !w.cardio && w.id === data.draft?.id) data.draft = undefined
  return { ...s, queue, data }
}
export function clearDevice(s: Store): Store {
  return {
    ...s,
    data: { ...s.data, draft: undefined, reportConfigs: [] },
    device: {},
    queue: [],
    scenario: 'online',
  }
}
export interface Repository {
  load: () => Store
  write: (state: Store) => void
  subscribe: (cb: (s: Store) => void) => () => void
}
export const repository: Repository = {
  load() {
    const raw = localStorage.getItem(storage)
    if (!raw) {
      const s = fresh(personal)
      this.write(s)
      return s
    }
    return activate(JSON.parse(raw))
  },
  write: (s) => localStorage.setItem(storage, JSON.stringify(s)),
  subscribe(cb) {
    const fn = (e: StorageEvent) => {
      if (e.key === storage && e.newValue) cb(activate(JSON.parse(e.newValue)))
    }
    window.addEventListener('storage', fn)
    return () => window.removeEventListener('storage', fn)
  },
}
export async function digest(text: string) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, '0')).join('')
}
export function session() {
  return localStorage.getItem(AUTH) !== 'off' || sessionStorage.getItem(AUTH) === 'in'
}
export function remember(enabled: boolean, inside: boolean) {
  localStorage.setItem(AUTH, enabled && inside ? 'on' : 'off')
  if (inside) sessionStorage.setItem(AUTH, 'in')
  else sessionStorage.removeItem(AUTH)
}
