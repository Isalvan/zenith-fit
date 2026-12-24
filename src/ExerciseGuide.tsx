import { useState } from 'react'
import { BookOpen, Bookmark, Check, Dumbbell } from 'lucide-react'
import { guide, musclesEs, related } from './catalog'
import type { Exercise, Props } from './model'
import { Modal } from './ui'
import './exercise-guide.css'

const positions: Record<string, string> = {
  start: 'Inicio',
  mid: 'Transición',
  end: 'Final',
  hold: 'Posición',
}

// Límite de ancho para láminas con espacio sobrante a ambos lados.
// Se respeta el mismo encuadre en todas las fases y se limita la altura en CSS.
const frameWidth: Record<string, number> = {
  'archer-push-up': 135,
  'bear-crawl': 165,
  'bench-press': 220,
  crunches: 155,
  'dead-bug': 120,
  'diamond-push-up': 165,
  'dumbbell-chest-press': 175,
  'dumbbell-pullover': 170,
  'glute-bridge': 170,
  inchworm: 165,
  'incline-bench-press': 250,
  'incline-dumbbell-press': 130,
  'knee-push-up': 130,
  'leg-curl': 145,
  'leg-raises': 150,
  'neck-extension': 140,
  'neck-flexion': 175,
  'plank-shoulder-tap': 180,
  'push-up': 135,
  'reverse-crunch': 160,
  'side-lying-leg-raise': 130,
  'side-plank': 150,
  'single-leg-glute-bridge': 130,
  'sit-up': 155,
  'skull-crushers': 205,
  'wide-push-up': 150,
}

function imageUrl(id: string, key: string) {
  const embedded = document.getElementById('guide-' + id)
  if (embedded?.textContent) return 'data:image/webp;base64,' + JSON.parse(embedded.textContent)[key]
  return './guia/' + id + '/' + key + '.webp'
}

export function Figure({
  ex,
  phase,
  priority = false,
}: {
  ex: Exercise
  phase?: string
  priority?: boolean
}) {
  const g = guide(ex)
  const [error, setError] = useState(false)
  if (!g || error)
    return (
      <div className="xf-none">
        <Dumbbell aria-hidden />
        <span>{error ? 'Sin imagen' : ex.muscle}</span>
      </div>
    )
  const key = phase || g.frames.at(-1)!
  return (
    <img
      className="xf-figure"
      style={{ maxWidth: (frameWidth[g.id] ?? 100) + '%' }}
      alt={phase ? ex.name + ' · ' + positions[key] : ''}
      loading={priority ? 'eager' : 'lazy'}
      decoding="async"
      src={imageUrl(g.id, key)}
      onLoad={() => setError(false)}
      onError={() => setError(true)}
    />
  )
}
export function Favorite({ ex, data, patch }: { ex: Exercise } & Pick<Props, 'data' | 'patch'>) {
  const ids = data.favorites ?? []
  const marked = ids.includes(ex.id)
  return (
    <button
      type="button"
      className="xf-star"
      aria-label={'Favorito · ' + ex.name}
      title={marked ? 'Quitar de favoritos' : 'Guardar en favoritos'}
      aria-pressed={marked}
      onClick={() => patch({ favorites: marked ? ids.filter((x) => x !== ex.id) : [...ids, ex.id] })}
    >
      <Bookmark size={20} fill={marked ? 'currentColor' : 'none'} />
    </button>
  )
}

export function ExerciseGuide({
  ex,
  close,
  onPick,
  picked = false,
  actions,
}: {
  ex: Exercise
  close: () => void
  onPick?: (e: Exercise) => void
  picked?: boolean
  actions?: Pick<Props, 'data' | 'patch'>
}) {
  const g = guide(ex)
  const [index, set] = useState(0)
  const phases = g?.frames ?? []
  const phase = phases[index]
  return (
    <Modal title={ex.name} onClose={close} wide titleAction={actions && <Favorite ex={ex} {...actions} />}>
      <div className="xf-detail">
        {g && (
          <div className="xf-image">
            <div className="xf-stage">
              <Figure key={phase} ex={ex} phase={phase} priority />
            </div>
            {phases.length > 1 && (
              <div className="xf-steps">
                {phases.map((k, i) => (
                  <button type="button" key={k} aria-pressed={i === index} onClick={() => set(i)}>
                    {positions[k]}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
        <div className="xf-description">
          <div className="kicker">{ex.muscle}</div>
          {g && <div className="xf-primary">{g.primary.map((k) => musclesEs[k]).join(' · ')}</div>}
          {!!g?.secondary.length && (
            <div>
              <div className="kicker muted">También trabaja</div>
              {g.secondary.map((k) => musclesEs[k]).join(', ')}
            </div>
          )}
          <div>
            <div className="kicker muted">Material</div>
            {g?.equipment.length ? g.equipment.join(', ') : ex.equipment}
          </div>
          {g && (
            <p className="small muted">
              {related.has(ex.id) ? 'Movimiento de referencia. El agarre o la máquina pueden variar. ' : ''}
              Ilustración generada con IA para identificar el ejercicio. Sin revisión técnica profesional.
            </p>
          )}
          {onPick && (
            <button
              type="button"
              className="btn primary"
              onClick={() => {
                onPick(ex)
                close()
              }}
            >
              <Check size={18} />
              {picked ? 'Quitar de la selección' : 'Añadir ejercicio'}
            </button>
          )}
        </div>
      </div>
    </Modal>
  )
}
export function GuideTrigger({ ex, compact = false }: { ex: Exercise; compact?: boolean }) {
  const [open, set] = useState(false)
  if (!guide(ex)) return null
  return (
    <>
      <button
        type="button"
        className={'xf-guide-button' + (compact ? ' compact' : '')}
        aria-label={'Ver ilustración de ' + ex.name}
        onClick={() => set(true)}
      >
        {compact ? <BookOpen size={19} /> : <Figure ex={ex} />}
      </button>
      {open && <ExerciseGuide ex={ex} close={() => set(false)} />}
    </>
  )
}
