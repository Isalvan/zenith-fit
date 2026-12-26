import { Component, useState, useRef, useEffect, type ReactNode, useCallback } from 'react'
import { createRoot } from 'react-dom/client'
import './base.css'
import './shell.css'
import {
  Bell,
  ChartNoAxesCombined,
  ChevronDown,
  ChevronRight,
  CloudOff,
  Dumbbell,
  History as HistoryIcon,
  House,
  Scale,
  Settings as Cog,
  Trophy,
  UserRound,
  LogOut,
  FileText,
  ShieldPlus,
  HeartPulse,
} from 'lucide-react'
import {
  type Props,
  type Page,
  type Routine,
  type Workout,
  type Data,
  type LogProps,
  fmt,
  today,
} from './model'
import {
  mode,
  useAccountStorage,
  forgetAccount,
  personal,
  repository,
  session,
  remember,
  retry,
  fresh,
  saveLocal,
  clearDevice,
  type Store,
} from './repository'
import { blankWorkout } from './seed'
import { Modal } from './ui'
import { Home } from './Home'
import { useCreatine } from './creatine'
import { History, Session, Protect } from './History'
import { Weight } from './Weight'
import { Settings, ProfilePage, Sync, Alerts, Exit } from './Settings'
import { Brand, Connected, Security, Login, Unlock, Consent } from './Access'
import { Routines, Planner } from './routines'
import { Library } from './library'
import { Strength, Cardio } from './logger'
import { Stats, Achievements, Monthly, levels } from './stats'
import { Backup, Reports } from './reports'
import { run } from './photos'
import { Remote, RESOURCES, normalizeIds, type Resource } from './api/sync'
import { listen } from './api/realtime'
import { onAccessLost } from './api/access'
import { ApiError, isNetworkError } from './api/client'
import { syncStatus } from './sync-status-logic'
import { SyncPill } from './sync-pill'
import { type User, LAST_USER, START_TIMEOUT, closing, finishLogout, lastUser, whoAmI, ensureZenith, loginWithGoogle, loginReturn, resumeAfterLogin, hubUrl, zenithRemoved, logout as serverLogout } from './api/session'
import { ConflictChoice, ServerLogin, ServerSync, ServerConnected, ServerConsent } from './Server'
import { Health } from './health/Health'
import { insideAether, isNativeApp } from './native/platform'
import { captureException } from '@sentry/browser'
import { startErrors } from './errors'
import './refinements.css'
import { Appearance } from './Appearance'
import './theme.css'
const nav = [
  ['home', 'Inicio', House],
  ['routines', 'Rutinas', Dumbbell],
  ['history', 'Historial', HistoryIcon],
  ['stats', 'Progreso', ChartNoAxesCombined],
  ['weight', 'Peso', Scale],
] as const
const pages: Page[] = [
  'home',
  'routines',
  'history',
  'stats',
  'weight',
  'plan',
  'library',
  'achievements',
  'monthly',
  'settings',
  'profile',
  'sync',
  'alerts',
  'security',
  'access',
  'consent',
  'reports',
  'backup',
  'cardio',
  'health',
]
function route(): Page {
  if (location.pathname.endsWith('/mcp-authorize') || location.hash === '#mcp-authorize') return 'consent'
  return pages.find((x) => location.hash === '#' + x) || 'home'
}
const MainPages: Page[] = ['history', 'weight', 'routines', 'plan', 'library', 'stats']
const loading = (
  <div className="loading">
    <Brand />
    <div className="loader" />
    <small role="status">Cargando tus datos…</small>
  </div>
)
const NO_ACCESS = 'Esta cuenta no tiene acceso a Zenith.'
/** Sin permiso: 403, o 404 al intentar activar Zenith. */
const noAccess = (e: unknown) =>
  e instanceof ApiError && (e.status === 403 || (e.status === 404 && e.path === '/applications/zenith/activation'))
/** Con la cuenta real: quién hay en sesión, su copia del dispositivo y la sincronización. */
function ServerStartup() {
  const [state, set] = useState<{ user?: User; offline?: boolean; error?: string; phase: 'check' | 'login' | 'ready' | 'fail' }>({
    phase: 'check',
  })
  const start = async () => {
    const error = loginReturn()
    if (resumeAfterLogin()) return
    const known = lastUser()
    try {
      const { user, offline } = await whoAmI()
      if (!user) return set({ phase: 'login', error })
      if (!offline)
        await ensureZenith(known?.id === user.id ? START_TIMEOUT : undefined).catch((e) => {
          if (!isNetworkError(e)) throw e
        })
      set({ phase: 'ready', user, offline })
    } catch (e) {
      set(noAccess(e) ? { phase: 'login', error: NO_ACCESS } : { phase: 'fail' })
    }
  }
  useEffect(() => void start(), [])
  useEffect(() => {
    if (state.phase !== 'ready') return
    let open = true
    const off = onAccessLost(() => {
      void zenithRemoved()
        .then((removed) => removed && open && set({ phase: 'login', error: NO_ACCESS }))
        .catch(() => {})
    })
    return () => {
      open = false
      off()
    }
  }, [state.phase])
  // Cerrada sin conexión: en cuanto se pueda se cierra también en el servidor y, con él, en las demás apps.
  const [pendingExit, setPendingExit] = useState(false)
  useEffect(() => {
    if (state.phase !== 'login') return
    const finish = () =>
      void finishLogout()
        .catch(() => {})
        .then(() => setPendingExit(closing()))
    setPendingExit(closing())
    if (!closing()) return
    const timer = setInterval(finish, 30000)
    window.addEventListener('online', finish)
    return () => {
      clearInterval(timer)
      window.removeEventListener('online', finish)
    }
  }, [state.phase])
  // Otra pestaña cerró la sesión.
  useEffect(() => {
    const closed = (e: StorageEvent) => {
      if (e.key === LAST_USER && !e.newValue) set({ phase: 'login' })
    }
    window.addEventListener('storage', closed)
    return () => window.removeEventListener('storage', closed)
  }, [])
  const denied = state.phase === 'login' && state.error === NO_ACCESS
  const [hub, setHub] = useState('')
  useEffect(() => {
    if (denied) void hubUrl().then(setHub)
  }, [denied])
  if (state.phase === 'check') return loading
  if (state.phase === 'fail') return <Failure onRetry={() => void start()} />
  if (state.phase === 'login' || !state.user)
    return (
      <ServerLogin
        error={state.error}
        hub={denied ? hub : ''}
        note={pendingExit ? 'Has salido de Zenith. Al volver la conexión se cerrará también en las demás apps.' : ''}
        login={async () => {
          const user = await loginWithGoogle()
          if (user) {
            try {
              await ensureZenith()
            } catch (e) {
              if (!noAccess(e)) throw e
              set({ phase: 'login', error: NO_ACCESS })
              throw new Error(NO_ACCESS)
            }
            set({ phase: 'ready', user })
          }
        }}
      />
    )
  return <ServerApp user={state.user} />
}
function ServerApp({ user }: { user: User }) {
  const [boot] = useState(() => {
    useAccountStorage(user.id)
    const store = repository.load()
    const normal = normalizeIds(store.data)
    if (normal !== store.data) repository.write({ ...store, data: normal })
    store.data = normal
    if (!localStorage.getItem('zenith-fit.sync.' + user.id) && !store.data.workouts.length)
      store.data.profile = { ...store.data.profile, name: user.name }
    let current = store
    const remote = new Remote(user.id, user.name, () => current.data)
    return { store, remote, follow: (s: Store) => (current = s) }
  })
  return <App initial={boot.store} remote={boot.remote} user={user} follow={boot.follow} />
}
function Startup() {
  if (mode === 'api') return <ServerStartup />
  return <LocalStartup />
}
function LocalStartup() {
  const [store, set] = useState<Store>(),
    [bad, fail] = useState(false)
  const load = () => {
    fail(false)
    setTimeout(() => {
      try {
        set(repository.load())
      } catch {
        fail(true)
      }
    }, 220)
  }
  useEffect(load, [])
  if (bad) return <Failure onRetry={load} />
  return store ? <App initial={store} /> : loading
}
function Failure({ onRetry }: { onRetry: () => void }) {
  return (
    <div className="loading">
      <Brand />
      <h2>No se pudo abrir la sección</h2>
      <p>Comprueba el almacenamiento del navegador y vuelve a intentarlo.</p>
      <button className="btn dark" onClick={onRetry}>
        Reintentar
      </button>
      <button className="btn" onClick={() => location.reload()}>
        Recargar
      </button>
    </div>
  )
}
class Boundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  render() {
    return this.state.failed ? (
      <Failure onRetry={() => this.setState({ failed: false })} />
    ) : (
      this.props.children
    )
  }
}
function App({
  initial,
  remote,
  user,
  follow,
}: {
  initial: Store
  remote?: Remote
  user?: User
  follow?: (s: Store) => void
}) {
  const [authenticated, auth] = useState(() => (remote ? true : session() && location.hash !== '#login'))
  const [expired, expire] = useState(false)
  const [pendingOps, countOps] = useState(remote?.pending ?? 0)
  const [conflicts, setConflicts] = useState(remote?.state.conflicts ?? [])
  const [later, postpone] = useState<string[]>([])
  const [locked, lock] = useState(!!initial.device.pin)
  const [store, render] = useState(initial)
  const ref = useRef(store)
  const { data, device, queue, scenario } = store
  const [message, tell] = useState('')
  const to = useRef(0)
  const toast = useCallback((text: string) => {
    tell(text)
    clearTimeout(to.current)
    to.current = window.setTimeout(() => tell(''), 3600)
  }, [])
  const commit = useCallback(
    (next: Store, msg?: string, fromServer = false) => {
      try {
        const prev = ref.current
        if (remote) {
          const data = normalizeIds(next.data)
          if (data !== next.data) next = { ...next, data }
        }
        repository.write(next)
        ref.current = next
        follow?.(next)
        render(next)
        if (remote && !fromServer) remote.track(prev.data, next.data)
        if (msg) toast(msg)
        return true
      } catch {
        toast('Error de almacenamiento. Libera espacio y vuelve a intentarlo.')
        return false
      }
    },
    [toast],
  )
  const update = useCallback(
    (delta: Partial<Store>, msg?: string) => commit({ ...ref.current, ...delta }, msg),
    [commit],
  )
  const patch = useCallback(
    (delta: Partial<Data>, msg?: string) => {
      if (ref.current.scenario === 'error' && 'profile' in delta) {
        toast('Error de guardado. Reintenta desde Ajustes y sincronización.')
        return
      }
      update({ data: { ...ref.current.data, ...delta } }, msg)
    },
    [update, toast],
  )
  useCreatine(data, patch)
  const draftReady = !!initial.data.draft?.moves.length
  const first = route() === 'consent' ? 'consent' : draftReady ? 'strength' : route()
  const [page, show] = useState<Page>(first),
    [seen, visit] = useState<Page[]>([first])
  const [workout, prepare] = useState<Workout>(() =>
    first === 'strength' ? initial.data.draft! : { ...blankWorkout(), name: '' },
  )
  const [editing, editMode] = useState(false),
    [selected, open] = useState<Workout>(),
    [protecting, protect] = useState<string>()
  const [popup, pop] = useState(''),
    [offline, network] = useState(!navigator.onLine)
  const [blocked, block] = useState<Workout>(),
    [failure, setFailure] = useState<{ w: Workout; c: number }>(),
    [waiting, wait] = useState(false)
  const [success, complete] = useState<{
    w: Workout
    conflicts: number
    milestones: number
    pending: boolean
  }>()
  const [rev, refresh] = useState(0)
  const [creating, requestEditor] = useState(false)
  const [demoFailure, simulate] = useState(false)
  const prev = useRef<Page>('home')
  const logging = page === 'cardio' || page === 'strength'
  function navigate(p: Page, push = true) {
    if (!logging) prev.current = page
    pop('')
    open(undefined)
    protect(undefined)
    tell('')
    if (p === 'cardio' && page !== 'cardio') {
      prepare({ ...blankWorkout(), name: '' })
      editMode(false)
    }
    show(p)
    visit((v) => (v.includes(p) ? v : [...v, p]))
    window.scrollTo(0, 0)
    if (push && location.hash !== '#' + p) history.pushState(null, '', '#' + p)
  }
  const go = (p: Page) => navigate(p)
  useEffect(() => {
    const onBack = () => {
      const p = route()
      if (location.hash === '#strength' && ref.current.data.draft?.moves.length) {
        prepare(ref.current.data.draft)
        editMode(false)
        navigate('strength', false)
      } else navigate(p, false)
    }
    window.addEventListener('popstate', onBack)
    return () => window.removeEventListener('popstate', onBack)
  })
  useEffect(
    () =>
      repository.subscribe((s) => {
        ref.current = s
        follow?.(s)
        render(s)
      }),
    [],
  )
  /** Lee del servidor y junta con la copia local (lo pendiente de enviar se conserva). */
  const pulling = useRef<Promise<void> | null>(null)
  const pull = useCallback(
    (resources: Resource[] = RESOURCES) => {
      if (!remote) return Promise.resolve()
      if (pulling.current) return pulling.current
      pulling.current = (async () => {
        try {
          syncStatus.step(remote.pending ? 'Enviando tus cambios…' : 'Conectando con el servidor…')
          await remote.flush()
          syncStatus.step('Trayendo tus datos…')
          const snap = await remote.pull(resources)
          commit({ ...ref.current, data: remote.merge(ref.current.data, snap, resources) }, undefined, true)
        } finally {
          pulling.current = null
        }
      })()
      return pulling.current
    },
    [remote, commit],
  )
  /** Enseña la animación mientras dura `run`; el resultado sale de cómo quede la cola. */
  const shown = useCallback(
    async (run: () => Promise<unknown>, step?: string) => {
      const finish = syncStatus.start(step)
      try {
        await run()
        const left = remote?.unsent
        finish(!left ? 'done' : navigator.onLine ? 'pending' : 'offline')
      } catch (error) {
        finish(isNetworkError(error) ? 'offline' : 'error')
        throw error
      }
    },
    [remote],
  )
  useEffect(() => {
    if (!remote || !user) return
    // Al guardar una sesión también se ve cómo sube.
    const sessions = () => remote.state.ops.filter((k) => k.startsWith('workout:'))
    let before = new Set(sessions())
    const off = remote.subscribe(() => {
      countOps(remote.pending)
      setConflicts(remote.state.conflicts)
      const now = sessions()
      if (now.some((k) => !before.has(k))) {
        // Fuera de este aviso de la cola, para no lanzar dos envíos a la vez.
        queueMicrotask(() => void shown(() => remote.flush(), 'Guardando tu sesión…'))
      }
      before = new Set(now)
      const restored = remote.takeRestored()
      if (!restored.length) return
      const { data } = ref.current
      const ids = restored.map((w) => w.id)
      const workouts = [...restored, ...data.workouts.filter((w) => !ids.includes(w.id))]
      commit(
        { ...ref.current, data: { ...data, workouts } },
        `«${restored[0].name}» no se ha borrado: se había cambiado en otro sitio.`,
        true,
      )
    })
    void shown(pull).catch((e) => {
      if (!isNetworkError(e)) toast('No se pudieron leer tus datos del servidor.')
    })
    let timer = 0
    const wanted = new Set<Resource>()
    const stop = listen(user.id, (change) => {
      const r = change.resource as Resource
      if (r && RESOURCES.includes(r)) wanted.add(r)
      else RESOURCES.forEach((x) => wanted.add(x))
      clearTimeout(timer)
      timer = window.setTimeout(() => {
        const list = [...wanted]
        wanted.clear()
        void pull(list).catch(() => {})
      }, 700)
    })
    // App Android: Health Connect al abrir y al volver (como mucho cada 15 minutos).
    let health = 0
    let resume: { remove: () => void } | undefined
    const syncWatch = async () => {
      if (Date.now() - health < 15 * 60000) return
      health = Date.now()
      try {
        const { syncHealth } = await import('./health/connect')
        const { newWeights } = await import('./health/Health')
        const r = await syncHealth(user.id)
        const weights = newWeights(ref.current.data.weights, r.weights)
        if (weights.length) patch({ weights: [...ref.current.data.weights, ...weights] })
      } catch (e) {
        console.warn('Health Connect:', e)
      }
    }
    if (isNativeApp()) {
      void syncWatch()
      void import('@capacitor/app').then(({ App: Native }) =>
        Native.addListener('resume', () => void syncWatch()).then((h) => (resume = h)),
      )
    }
    let last = Date.now()
    const back = () => {
      if (document.visibilityState === 'visible' && Date.now() - last > 30000) {
        last = Date.now()
        void shown(pull).catch(() => {})
      }
    }
    const expired = () => expire(true)
    document.addEventListener('visibilitychange', back)
    window.addEventListener('zenith:unauthenticated', expired)
    return () => {
      off()
      stop()
      resume?.remove()
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', back)
      window.removeEventListener('zenith:unauthenticated', expired)
    }
  }, [])
  function recover(manual = true) {
    if (remote) {
      const queued = remote.pending
      void (manual || queued ? shown(pull) : pull()).catch(() => {})
      return
    }
    const before = ref.current,
      after = retry(before, manual, !navigator.onLine)
    if (manual) syncStatus.start()(after.queue.length ? (navigator.onLine ? 'pending' : 'offline') : 'done')
    if (before.queue.length || after.data !== before.data || manual)
      commit(after, !manual && before.queue.length > after.queue.length ? 'Sesión sincronizada' : undefined)
  }
  useEffect(() => {
    let hidden = 0
    const online = () => {
      network(!navigator.onLine)
      if (navigator.onLine) recover(false)
    }
    const visible = () => {
      if (document.hidden) hidden = Date.now()
      else if (hidden && Date.now() - hidden >= 300000 && ref.current.device.pin) lock(true)
    }
    const timer = setInterval(() => {
      if (remote) {
        if (remote.pending) void remote.flush()
      } else if (ref.current.queue.length || ref.current.data.plan.pending) recover(false)
    }, 60000)
    window.addEventListener('online', online)
    window.addEventListener('offline', online)
    document.addEventListener('visibilitychange', visible)
    if (!remote && navigator.onLine && ref.current.queue.length) recover(false)
    return () => {
      clearInterval(timer)
      window.removeEventListener('online', online)
      window.removeEventListener('offline', online)
      document.removeEventListener('visibilitychange', visible)
    }
  }, [])
  const conflict = logging ? undefined : conflicts.find((c) => !later.includes(c.key))
  function choose(keep: 'mine' | 'theirs') {
    if (!remote || !conflict) return
    const theirs = remote.resolve(conflict.key, keep)
    if (!theirs) return
    const { data } = ref.current
    const swap = <T extends { id: string }>(list: T[]) => list.map((x) => (x.id === theirs.id ? (theirs as unknown as T) : x))
    const col = conflict.key.startsWith('routine:') ? 'routines' : 'workouts'
    commit({ ...ref.current, data: { ...data, [col]: swap(data[col] as { id: string }[]) } }, 'Versión guardada', true)
  }
  function launch(w: Workout, force = false) {
    if (!force && ref.current.data.draft?.moves.length) {
      block(w)
      return
    }
    patch({ draft: w })
    prepare(w)
    editMode(false)
    go('strength')
  }
  function start(r: Routine, once?: boolean) {
    launch(blankWorkout(r, once))
  }
  function resume() {
    if (data.draft) launch(data.draft, true)
  }
  function edit(w: Workout) {
    go(w.cardio ? 'cardio' : 'strength')
    prepare(w)
    editMode(true)
  }
  function leave() {
    go(editing ? 'history' : page === 'strength' ? 'home' : prev.current === 'cardio' ? 'home' : prev.current)
  }
  function discard() {
    if (!editing && page === 'strength') patch({ draft: undefined })
    leave()
  }
  async function save(w: Workout, c = 0) {
    if (ref.current.scenario === 'error') {
      setFailure({ w, c })
      return
    }
    if (ref.current.scenario === 'slow') {
      wait(true)
      await new Promise((r) => setTimeout(r, 4000))
      wait(false)
    }
    const state = ref.current
    const next = saveLocal(state, w, editing, !remote && !navigator.onLine)
    if (!commit(next)) {
      setFailure({ w, c })
      return
    }
    setFailure(undefined)
    const before = levels(state.data)
    const milestones = levels(next.data).filter((value, i) => value > before[i]).length
    const pending = remote ? !navigator.onLine : next.queue.some((x) => x.workout.id === w.id)
    go(editing ? 'history' : 'home')
    complete({ w, conflicts: c, milestones, pending })
  }
  async function logout(clear: boolean) {
    // Los avisos de creatina son de esta cuenta.
    const quiet = async () => {
      if (isNativeApp()) await (await import('./native/creatine')).cancelCreatine()
    }
    if (remote && user) {
      try {
        await serverLogout()
      } catch (e) {
        if (!isNetworkError(e)) return toast('No se pudo cerrar la sesión.')
      }
      await quiet()
      if (clear) {
        forgetAccount(user.id)
        remote.clear()
      }
      location.replace(location.pathname + '#home')
      location.reload()
      return
    }
    await quiet()
    if (clear) commit(clearDevice(ref.current))
    remember(false, false)
    auth(false)
    lock(false)
    visit([])
    refresh((v) => v + 1)
    pop('')
    show('home')
    history.replaceState(null, '', '#login')
  }
  const props: Props = { data, patch, toast, go }
  const manage = { ...props, store, update }
  const log: LogProps = { ...props, initial: workout, editing, save, leave, discard }
  const access = { open, protect }
  const cached = {
    routines: <Routines {...props} start={start} creating={creating} consumed={() => requestEditor(false)} />,
    plan: <Planner {...props} start={start} />,
    library: <Library {...props} />,
    history: <History {...props} {...access} />,
    weight: <Weight {...props} />,
    stats: <Stats {...props} />,
  }
  const current =
    page === 'plan' || page === 'library'
      ? 'routines'
      : page === 'monthly' || page === 'achievements' || page === 'health'
        ? 'stats'
        : page
  if (!authenticated)
    return (
      <Login
        enter={(rememberMe) => {
          remember(rememberMe, true)
          auth(true)
          lock(!!device.pin)
          if (route() === 'consent') go('consent')
          else if (data.draft?.moves.length) resume()
          else go('home')
        }}
      />
    )
  if (locked && device.pin)
    return (
      <div className="loading">
        <Brand />
        <h2>Aplicación bloqueada</h2>
        <Unlock
          store={store}
          update={update}
          logout={logout}
          unlock={() => {
            lock(false)
            if (data.draft?.id === workout.id && !editing) prepare(data.draft)
          }}
        />
      </div>
    )
  if (expired)
    return (
      <ServerLogin
        error="Tu sesión ha caducado. Vuelve a entrar; los cambios de este dispositivo se conservan."
        login={async () => {
          if (await loginWithGoogle()) {
            expire(false)
            void pull().catch(() => {})
          }
        }}
      />
    )
  if (demoFailure) return <Failure onRetry={() => simulate(false)} />
  const hasAlert = !!queue.length || !device.read
  return (
    <>
      {!logging && (
        <header className="top">
          <div className="frame nav-bar">
            <button className="brand-link" aria-label="Zenith Fit · Inicio" onClick={() => go('home')}>
              <Brand />
            </button>
            <nav aria-label="Navegación principal">
              {nav.map(([key, label, Icon]) => (
                <button key={key} aria-current={current === key ? 'page' : undefined} onClick={() => go(key)}>
                  <Icon />
                  {label}
                </button>
              ))}
            </nav>
            <div className="nav-tools">
              <button
                aria-label="Notificaciones"
                className={'icon bell ' + (hasAlert ? 'badge' : '')}
                onClick={() => {
                  pop('alerts')
                  update({ device: { ...device, read: true } })
                }}
              >
                <Bell />
              </button>
              <button
                className={personal ? 'avatar personal-avatar' : 'avatar'}
                aria-label={'Perfil y ajustes · ' + data.profile.name}
                onClick={() => pop('account')}
              >
                {personal ? <UserRound /> : <img alt="" src={run} />}
                <span>{data.profile.name.split(' ')[0]}</span>
                <ChevronDown />
              </button>
            </div>
          </div>
        </header>
      )}
      <main className={'frame ' + (logging ? 'log-wrap' : '')} key={rev}>
        {(offline || scenario === 'offline' || queue.length > 0 || pendingOps > 0) && (
          <button className="notice" disabled={logging} onClick={() => go('sync')}>
            <CloudOff />
            {offline || scenario === 'offline' ? 'Sin conexión · ' : ''}
            {queue.length || pendingOps
              ? (queue.length || pendingOps) + ' sin sincronizar'
              : 'Los cambios quedarán guardados en el dispositivo'}
            {!logging && <ChevronRight />}
          </button>
        )}
        {!!conflicts.length && !logging && (
          <button className="notice" onClick={() => postpone([])}>
            <CloudOff />
            {conflicts.length === 1 ? 'Un cambio hecho en dos sitios' : conflicts.length + ' cambios hechos en dos sitios'}
            {' · Elegir versión'}
            <ChevronRight />
          </button>
        )}
        {scenario === 'update' && (
          <div className="notice">
            {data.draft ? 'Termina o descarta la sesión antes de actualizar.' : 'Nueva versión disponible'}
            <button
              disabled={!!data.draft}
              className="link"
              onClick={() => {
                update({ scenario: 'online' })
                location.reload()
              }}
            >
              Actualizar
            </button>
          </div>
        )}
        {MainPages.filter((k) => seen.includes(k)).map((k) => (
          <div hidden={page !== k} key={k} className="fade-in">
            <Boundary>{cached[k as keyof typeof cached]}</Boundary>
          </div>
        ))}
        <Boundary key={page}>
          {page === 'home' && (
            <Home
              {...props}
              {...access}
              create={() => {
                requestEditor(true)
                go('routines')
              }}
              start={start}
              free={() => launch(blankWorkout())}
              resume={resume}
            />
          )}
          {page === 'strength' && <Strength {...log} />}
          {page === 'cardio' && <Cardio {...log} />}
          {page === 'settings' && <Settings {...props} exit={() => pop('exit')} />}
          {page === 'profile' && <ProfilePage {...props} />}
          {page === 'security' && <Security {...manage} logout={logout} lock={() => lock(true)} />}
          {page === 'sync' && remote && (
            <ServerSync
              data={data}
              decide={(key) => postpone((v) => v.filter((k) => k !== key))}
              remote={remote}
              go={go}
              recover={() => recover()}
              reload={() => void shown(pull).catch(() => {})}
            />
          )}
          {page === 'sync' && !remote && (
            <Sync
              {...manage}
              simulateError={() => simulate(true)}
              recover={() => recover()}
              reset={(empty) => {
                commit(fresh(empty))
                refresh((v) => v + 1)
                visit([])
                go('home')
              }}
            />
          )}
          {page === 'alerts' && <Alerts {...props} />}
          {page === 'access' && (remote ? <ServerConnected go={go} toast={toast} /> : <Connected {...manage} />)}
          {page === 'consent' && (remote ? <ServerConsent email={user?.email || ''} /> : <Consent {...manage} />)}
          {page === 'health' && <Health {...props} online={!!remote} />}
          {page === 'achievements' && <Achievements {...props} />}
          {page === 'monthly' && <Monthly {...props} />}
          {page === 'reports' && <Reports {...props} />}
          {page === 'backup' && <Backup {...props} />}
        </Boundary>
      </main>
      {popup === 'account' && (
        <Modal title={data.profile.name} onClose={() => pop('')}>
          <Appearance />
          <button
            className="line-item workspace-link"
            onClick={() => {
              const target = new URL(location.href)
              target.search = personal ? '?demo' : '?personal'
              target.hash = personal ? 'home' : 'routines'
              window.open(target.href, '_blank', 'noopener')
            }}
          >
            <Dumbbell />
            {personal ? 'Ver cuenta de ejemplo' : 'Abrir mis rutinas'}
            <ChevronRight />
          </button>
          <p className="small muted">
            Se abre en otra pestaña. Los datos del ejemplo y los tuyos se guardan por separado en este
            navegador.
          </p>
          <div className="line-list">
            {(
              [
                ['profile', 'Perfil deportivo', UserRound],
                ['achievements', 'Logros', Trophy],
                ['health', 'Salud', HeartPulse],
                ['reports', 'Informes', FileText],
                ['settings', 'Ajustes', Cog],
                ['sync', remote ? 'Sincronización' : 'Sincronización y demo', CloudOff],
              ] as const
            ).map(([k, label, Icon]) => (
              <button key={k} className="line-item" onClick={() => go(k)}>
                <Icon />
                {label}
                <ChevronRight />
              </button>
            ))}
            <button className="line-item" onClick={() => pop('exit')}>
              <LogOut />
              Cerrar sesión
              <ChevronRight />
            </button>
          </div>
        </Modal>
      )}
      {popup === 'alerts' && (
        <Modal title="Notificaciones" onClose={() => pop('')}>
          <div className="line-list">
            {!!queue.length && (
              <button className="line-item" onClick={() => go('sync')}>
                <CloudOff />
                Revisar pendientes
                <ChevronRight />
              </button>
            )}
            <button className="line-item" onClick={() => go('achievements')}>
              <Trophy />
              Logros y novedades
              <ChevronRight />
            </button>
            <button className="line-item" onClick={() => go('alerts')}>
              <Bell />
              Configurar avisos
              <ChevronRight />
            </button>
            <button
              className="line-item"
              onClick={() => {
                pop('')
                protect(today())
              }}
            >
              <ShieldPlus />
              Proteger un día
              <ChevronRight />
            </button>
          </div>
        </Modal>
      )}
      {popup === 'exit' && (
        <Exit
          store={remote ? { ...store, queue: new Array(remote.unsent) } : store}
          close={() => pop('')}
          logout={(clear) => void logout(clear)}
        />
      )}
      {selected && <Session {...props} w={selected} close={() => open(undefined)} edit={edit} />}
      {protecting && <Protect {...props} initial={protecting} close={() => protect(undefined)} />}
      {conflict && (
        <ConflictChoice
          key={conflict.key}
          data={data}
          conflict={conflict}
          choose={choose}
          close={() => postpone((v) => [...v, conflict.key])}
        />
      )}
      {blocked && (
        <Modal title="Hay una sesión en curso" onClose={() => block(undefined)}>
          <div className="stack">
            <p>
              Continúa «{data.draft?.name}» o descarta el borrador para empezar «{blocked.name}».
            </p>
            <button
              className="btn primary"
              onClick={() => {
                block(undefined)
                resume()
              }}
            >
              Continuar borrador
            </button>
            <button
              className="btn"
              onClick={() => {
                block(undefined)
                launch(blocked, true)
              }}
            >
              Descartar borrador y empezar
            </button>
          </div>
        </Modal>
      )}
      {waiting && (
        <Modal title="Guardando sesión" onClose={() => {}}>
          <div className="loader" />
          <p>Esperando confirmación…</p>
        </Modal>
      )}
      {failure && (
        <Modal title="No se pudo guardar" onClose={() => setFailure(undefined)}>
          <div className="stack">
            <p>Revisa el almacenamiento o reintenta con la conexión simulada restablecida.</p>
            <button
              className="btn primary"
              onClick={() => {
                update({ scenario: 'online' })
                save(failure.w, failure.c)
              }}
            >
              Reintentar
            </button>
          </div>
        </Modal>
      )}
      {success && (
        <Modal
          title={success.pending ? 'Copia guardada en el dispositivo' : 'Sesión guardada'}
          onClose={() => complete(undefined)}
        >
          <div className="stack">
            <h3>
              {success.w.name} · {fmt(success.w.date)}
            </h3>
            {!!success.conflicts && (
              <p role="alert">
                {success.conflicts === 1
                  ? 'Se detectó un conflicto.'
                  : 'Se detectaron ' + success.conflicts + ' conflictos.'}{' '}
                Conservamos las series locales y añadimos los cambios compatibles.
              </p>
            )}
            {!!success.milestones && (
              <button
                className="line-item"
                onClick={() => {
                  complete(undefined)
                  go('achievements')
                }}
              >
                <Trophy />
                Nuevos niveles de logro · {success.milestones}
                <ChevronRight />
              </button>
            )}
            {success.pending ? (
              <>
                <p>La sesión espera sincronización.</p>
                <button
                  className="btn dark"
                  onClick={() => {
                    complete(undefined)
                    go('sync')
                  }}
                >
                  Revisar envío
                </button>
              </>
            ) : (
              <button
                className="btn dark"
                onClick={() => {
                  open(success.w)
                  complete(undefined)
                }}
              >
                Ver sesión
              </button>
            )}
            <button className="btn" onClick={() => complete(undefined)}>
              Listo
            </button>
          </div>
        </Modal>
      )}
      <SyncPill />
      {message && (
        <div className="toast" role="status">
          {message}
        </div>
      )}
    </>
  )
}
if (isNativeApp()) void import('./native/shell').then((m) => m.startNativeShell())
// La PWA guarda la versión en caché; dentro de la app Android eso servía la web de la APK
// anterior tras actualizar. Allí se quita el service worker; en el navegador se registra, y también
// dentro de la app Aether, que carga la web publicada: sin él no abriría sin conexión.
if ('serviceWorker' in navigator) {
  if (isNativeApp() && !insideAether()) {
    void navigator.serviceWorker.getRegistrations().then((regs) => regs.forEach((r) => void r.unregister()))
    if ('caches' in window) void caches.keys().then((keys) => keys.forEach((k) => void caches.delete(k)))
  } else if (import.meta.env.PROD && document.querySelector('link[rel="manifest"]')) {
    window.addEventListener('load', () => void navigator.serviceWorker.register('/sw.js', { scope: '/' }))
  }
}
if (mode === 'api') startErrors(import.meta.env.VITE_SENTRY_DSN, import.meta.env.VITE_RELEASE)
createRoot(document.getElementById('root')!, {
  // Lo que recoge Boundary no llega a la ventana, donde escucha Sentry.
  onCaughtError: (error) => {
    console.error(error)
    captureException(error)
  },
}).render(
  <Boundary>
    <Startup />
  </Boundary>,
)
