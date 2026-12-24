import { useEffect, useMemo, useRef, useState } from 'react'
import { Check, Expand, Pencil, Plus, Search, Trash2, X } from 'lucide-react'
import { muscles, norm, sorted, type Exercise, type Props } from './model'
import { guide, matchesExercise, byAlias } from './catalog'
import { allExercises, isCatalogExercise } from './plan-logic'
import { ExerciseGuide, Favorite, Figure } from './ExerciseGuide'
import './exercise-browser.css'

type BrowserProps = Pick<Props, 'data' | 'patch'> & {
  onPick?: (e: Exercise) => void
  onBatch?: (list: Exercise[]) => void
  exclude?: string[]
  create: (term: string, selected: Exercise[]) => void
  edit?: (e: Exercise) => void
  remove?: (e: Exercise) => void
}
const scopes = ['Todos', 'Favoritos', 'Recientes', 'Propios', 'Catálogo']
const category = (ex: Exercise) => {
  const kit = guide(ex)?.equipment
  if (!kit?.length) return ex.equipment
  if (kit.includes('Polea')) return 'Polea'
  if (kit.includes('Multipower')) return 'Multipower'
  if (kit.includes('Mancuerna')) return 'Mancuerna'
  if (kit.includes('Barra')) return 'Barra'
  if (kit.includes('Minibanda')) return 'Banda'
  if (kit.includes('Máquina de cardio')) return 'Máquina'
  return ex.equipment
}
const PAGE = 24
export function ExerciseBrowser({
  data,
  patch,
  onPick,
  onBatch,
  exclude,
  create,
  edit,
  remove,
}: BrowserProps) {
  const [query, search] = useState(''),
    [group, filter] = useState(''),
    [kit, equip] = useState(''),
    [scope, show] = useState('Todos')
  const [visible, more] = useState(PAGE)
  const [selected, select] = useState<Exercise[]>([])
  const [detail, view] = useState<Exercise>()
  const list = useRef<HTMLDivElement>(null)
  const { pool, equipment } = useMemo(() => {
    const excluded = new Set(exclude)
    const pool = allExercises(data.custom).filter((e) => !excluded.has(e.id))
    const equipment = Array.from(new Set(pool.map(category))).sort((a, b) => a.localeCompare(b, 'es'))
    return { pool, equipment }
  }, [data.custom, exclude])
  const recent = useMemo(
    () => new Set(sorted(data.workouts).flatMap((w) => w.moves.map((m) => m.exercise.id))),
    [data.workouts],
  )
  const favorites = useMemo(() => new Set(data.favorites), [data.favorites])
  const entries = useMemo(() => {
    const q = norm(query)
    const results = pool.filter((ex) => {
      if (group && ex.muscle !== group) return false
      if (kit && category(ex) !== kit) return false
      if (scope === 'Favoritos' && !favorites.has(ex.id)) return false
      if (scope === 'Recientes' && !recent.has(ex.id)) return false
      if (scope === 'Propios' && isCatalogExercise(ex)) return false
      if (scope === 'Catálogo' && !isCatalogExercise(ex)) return false
      return !q || matchesExercise(ex, q)
    })
    const exact = byAlias(q)
    const rank = new Map([...recent].map((id, i) => [id, i]))
    const priority = (e: Exercise) => {
      if (q) {
        if (exact?.id === e.id || norm(e.name) === q) return -10
        if (norm(e.name).startsWith(q)) return -5
      }
      if (scope === 'Recientes') return rank.get(e.id) ?? 1000
      if (favorites.has(e.id)) return -3
      if (onPick && recent.has(e.id)) return -2
      if (!isCatalogExercise(e)) return 2
      return 0
    }
    return results.sort((a, b) => priority(a) - priority(b))
  }, [pool, group, kit, scope, query, favorites, recent, onPick])
  const tail = useRef<HTMLDivElement>(null)
  const hasMore = entries.length > visible
  useEffect(() => {
    const end = tail.current
    if (!end || !hasMore) return
    if (!('IntersectionObserver' in window)) {
      more(entries.length)
      return
    }
    // El viewport también respeta el recorte de la lista desplazable del diálogo.
    const scroller = list.current
    const root = scroller && getComputedStyle(scroller).overflowY === 'auto' ? scroller : null
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return
        observer.disconnect()
        more(visible + PAGE)
      },
      { root, rootMargin: '0px 0px 480px 0px' },
    )
    observer.observe(end)
    return () => observer.disconnect()
  }, [hasMore, visible, entries.length, scope, group, kit, query])

  function resetPage() {
    more(PAGE)
    if (list.current) list.current.scrollTop = 0
  }
  const reset = () => {
    search('')
    filter('')
    equip('')
    show('Todos')
    resetPage()
  }
  function pick(e: Exercise) {
    if (onBatch)
      select((prev) => (prev.some((x) => x.id === e.id) ? prev.filter((x) => x.id !== e.id) : [...prev, e]))
    else if (onPick) onPick(e)
    else view(e)
  }
  const filtered = !!query || !!group || !!kit || scope !== 'Todos'
  return (
    <div className={'xf-browser' + (onPick ? ' xf-picker' : '')}>
      <div className="xf-filters">
        <div className="xf-search">
          <Search size={19} aria-hidden />
          <input
            type="search"
            value={query}
            onChange={(e) => {
              search(e.target.value)
              resetPage()
            }}
            placeholder="Busca un ejercicio o músculo"
            aria-label={onPick ? 'Buscar ejercicio' : 'Buscar en la biblioteca'}
          />
        </div>
        <select
          value={group}
          aria-label="Grupo muscular"
          onChange={(e) => {
            filter(e.target.value)
            resetPage()
          }}
        >
          <option value="">Músculo</option>
          {muscles.map((m) => (
            <option key={m}>{m}</option>
          ))}
        </select>
        <select
          value={kit}
          aria-label="Filtrar por material"
          onChange={(e) => {
            equip(e.target.value)
            resetPage()
          }}
        >
          <option value="">Material</option>
          {equipment.map((m) => (
            <option key={m}>{m}</option>
          ))}
        </select>
      </div>
      <div className="xf-scopes" role="group" aria-label="Mostrar ejercicios">
        {scopes
          .filter((s) => s !== 'Catálogo' || !onPick)
          .map((s) => (
            <button
              type="button"
              key={s}
              onClick={() => {
                show(s)
                resetPage()
              }}
              aria-pressed={scope === s}
            >
              {s}
            </button>
          ))}
        <span aria-live="polite">
          {entries.length} {entries.length === 1 ? 'ejercicio' : 'ejercicios'}
        </span>
      </div>
      <div className="xf-results" ref={list}>
        {entries.length ? (
          <div className="xf-grid">
            {entries.slice(0, visible).map((ex) => {
              const own = !isCatalogExercise(ex)
              const position = selected.findIndex((e) => e.id === ex.id)
              return (
                <article className="xf-tile" key={ex.id}>
                  <button
                    type="button"
                    className="xf-choice"
                    aria-pressed={onBatch ? position !== -1 : undefined}
                    onClick={() => pick(ex)}
                  >
                    <div className="xf-art">
                      <Figure ex={ex} />
                    </div>
                    <div className="xf-label">
                      <strong>{ex.name}</strong>
                      <span>
                        {ex.muscle} · {category(ex)}
                        {own ? ' · Propio' : ''}
                      </span>
                    </div>
                    {onPick && (
                      <span className="xf-add" aria-hidden>
                        {position >= 0 ? position + 1 : <Plus size={19} />}
                      </span>
                    )}
                  </button>
                  {onPick && guide(ex) && (
                    <button
                      type="button"
                      className="xf-inspect"
                      aria-label={'Ver ilustración de ' + ex.name}
                      onClick={() => view(ex)}
                    >
                      <Expand size={18} />
                    </button>
                  )}
                  <Favorite ex={ex} data={data} patch={patch} />
                  {!onPick && own && (
                    <div className="row xf-own">
                      <button
                        type="button"
                        className="icon"
                        aria-label={'Editar ' + ex.name}
                        onClick={() => edit?.(ex)}
                      >
                        <Pencil size={17} />
                      </button>
                      <button
                        type="button"
                        className="icon"
                        aria-label={'Eliminar ' + ex.name}
                        onClick={() => remove?.(ex)}
                      >
                        <Trash2 size={17} />
                      </button>
                    </div>
                  )}
                </article>
              )
            })}
          </div>
        ) : (
          <div className="xf-empty">
            <h3>
              {scope === 'Favoritos' && !favorites.size
                ? 'Todavía no tienes favoritos'
                : scope === 'Propios' && !data.custom.length
                  ? 'Sin ejercicios propios'
                  : 'Sin coincidencias'}
            </h3>
            <p className="muted">
              {scope === 'Favoritos' && !favorites.size
                ? 'Guarda ejercicios desde su ficha para tenerlos a mano.'
                : 'Prueba otro nombre o cambia los filtros.'}
            </p>
            {filtered && (
              <button type="button" className="btn" onClick={reset}>
                Limpiar filtros
              </button>
            )}
          </div>
        )}
        {hasMore && <div ref={tail} className="xf-tail" aria-hidden="true" />}
        <span className="sr-only" role="status">
          {Math.min(visible, entries.length)} de {entries.length} ejercicios
        </span>
        {(onPick || !entries.length || scope === 'Propios') && (
          <button
            type="button"
            aria-label="Crear ejercicio propio"
            className="link xf-custom"
            onClick={() => create(query, selected)}
          >
            Crear ejercicio propio
          </button>
        )}
      </div>
      {onBatch && (
        <div className="xf-batch">
          <button
            type="button"
            className="icon"
            aria-label="Vaciar selección"
            onClick={() => select([])}
            disabled={!selected.length}
          >
            <X size={20} />
          </button>
          <button
            type="button"
            className="btn primary"
            disabled={!selected.length}
            onClick={() => onBatch(selected)}
          >
            <Check size={18} />
            {selected.length
              ? 'Añadir ' + selected.length + (selected.length === 1 ? ' ejercicio' : ' ejercicios')
              : 'Selecciona ejercicios'}
          </button>
        </div>
      )}
      {detail && (
        <ExerciseGuide
          ex={detail}
          close={() => view(undefined)}
          onPick={onPick ? pick : undefined}
          picked={selected.some((x) => x.id === detail.id)}
          actions={{ data, patch }}
        />
      )}
    </div>
  )
}
