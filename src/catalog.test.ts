import { it, expect } from 'vitest'
import { catalog, guide, related, matchesExercise, byAlias } from './catalog'
import { norm, muscles } from './model'
import { allExercises } from './plan-logic'
it('conserva 35 identidades, con 415 guías distintas y cuatro variantes de referencia', () => {
  expect(new Set(catalog.map((x) => x.id)).size).toBe(419)
  expect(new Set(catalog.map((x) => norm(x.name))).size).toBe(419)
  expect(allExercises([])).toHaveLength(419)
  expect(related.size).toBe(4)
  const guides = new Set(catalog.map((e) => guide(e)!))
  expect(guides.size).toBe(415)
  expect([...guides].flatMap((g) => g.frames)).toHaveLength(796)
  expect(catalog.every((e) => muscles.includes(e.muscle) && e.name.length <= 60 && e.equipment)).toBe(true)
})
it('admite acentos, alias, materiales y búsquedas por varias palabras', () => {
  expect(byAlias('bench press')?.id).toBe('bench-press')
  expect(byAlias('peso muerto')?.id).toBe('deadlift')
  expect(byAlias('Tricep pushdown')?.id).toBe('tricep-pushdown')
  expect(matchesExercise(catalog[0], 'barra banca')).toBe(true)
  expect(matchesExercise(catalog[9], 'jalon polea')).toBe(true)
  expect(matchesExercise(catalog[10], 'biceps')).toBe(false)
})
