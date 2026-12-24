import { expect, it } from 'vitest'
import { differences } from './conflict-logic'
import type { Workout } from './model'

const bench = { id: 'bench', name: 'Press de banca', muscle: 'Pecho', equipment: 'Barra' }
const squat = { ...bench, id: 'squat', name: 'Sentadilla' }
const w: Workout = {
  id: 'a',
  name: 'Torso',
  date: '2026-12-01',
  created: '',
  start: '09:00',
  end: '10:00',
  notes: '',
  moves: [{ exercise: bench, sets: [{ id: '1', type: 'R', kg: 82.5, reps: 8, rpe: 9 }] }],
}

it('enseña solo lo que cambia, con los ejercicios que faltan en una de las dos', () => {
  const theirs = {
    ...w,
    notes: 'Bien',
    moves: [
      { exercise: bench, sets: [{ id: '2', type: 'R' as const, kg: 80, reps: 8, drops: [{ kg: 60, reps: 5 }] }] },
      { exercise: squat, sets: [{ id: '3', type: 'R' as const, kg: 100, reps: 5 }] },
    ],
  }
  expect(differences(w, theirs)).toEqual([
    { label: 'Notas', mine: '—', theirs: 'Bien' },
    { label: 'Press de banca', mine: '82,5 kg × 8 rep. (9)', theirs: '80 kg × 8 rep. + 60 kg × 5 rep.' },
    { label: 'Sentadilla', mine: '—', theirs: '100 kg × 5 rep.' },
  ])
})
it('sin diferencias visibles no hay filas', () => {
  expect(differences(w, { ...w, moves: w.moves.map((m) => ({ ...m, sets: m.sets.map((s) => ({ ...s, id: 'z' })) })) })).toEqual([])
})
