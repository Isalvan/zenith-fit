/** Qué cambia entre dos versiones de una sesión o rutina, en frases que se puedan comparar de un vistazo. */
import { type Entry, type Move, type Routine, type Workout, fmt } from './model'

export interface Difference {
  label: string
  mine: string
  theirs: string
}

const number = (v: number) => v.toLocaleString('es-ES')
const entry = (e: Entry) =>
  [e.kg !== undefined ? `${number(e.kg)} kg` : '', e.reps !== undefined ? `${e.reps} rep.` : ''].filter(Boolean).join(' × ') +
  (e.rpe !== undefined ? ` (${number(e.rpe)})` : '')
const sets = (m: Move) =>
  m.sets
    .map((s) => [s, ...(s.drops || [])].map((e) => entry(e === s && s.kg === undefined && s.reps === undefined ? s.target || s : e)).join(' + ').trim() || 'sin datos')
    .join(', ')

function rows(item: Workout | Routine) {
  const out = new Map<string, string>([['Nombre', item.name]])
  if ('date' in item) {
    out.set('Fecha', fmt(item.date, { dateStyle: 'long' }))
    out.set('Horario', [item.start, item.end].filter(Boolean).join(' – '))
    out.set('Notas', item.notes)
    const c = item.cardio
    if (c) {
      out.set('Actividad', c.mode)
      out.set('Duración', `${c.minutes} min`)
      if (c.km) out.set('Distancia', `${number(c.km)} km`)
      if (c.kcal) out.set('Calorías', number(c.kcal))
      if (c.bpm) out.set('Pulso medio', number(c.bpm))
      if (c.steps) out.set('Pasos', number(c.steps))
    }
  }
  item.moves.forEach((m) => {
    let label = m.exercise.name
    for (let i = 2; out.has(label); i++) label = `${m.exercise.name} (${i})`
    out.set(label, sets(m))
  })
  return out
}

export function differences(mine: Workout | Routine, theirs: Workout | Routine): Difference[] {
  const a = rows(mine)
  const b = rows(theirs)
  return [...new Set([...a.keys(), ...b.keys()])]
    .filter((label) => (a.get(label) || '') !== (b.get(label) || ''))
    .map((label) => ({ label, mine: a.get(label) || '—', theirs: b.get(label) || '—' }))
}
