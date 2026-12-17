import { norm, type Exercise } from './model'
import illustrations from './illustrations.json'
export const originalCatalog: Exercise[] = [
  {
    id: 'bench-press',
    name: 'Press de banca',
    equipment: 'Barra',
    muscle: 'Pecho',
  },
  {
    id: 'incline-db-press',
    name: 'Press inclinado mancuernas',
    equipment: 'Mancuerna',
    muscle: 'Pecho',
  },
  {
    id: 'cable-fly',
    name: 'Cruces en polea',
    equipment: 'Cable',
    muscle: 'Pecho',
  },
  {
    id: 'chest-press-machine',
    name: 'Press pecho máquina',
    equipment: 'Máquina',
    muscle: 'Pecho',
  },
  {
    id: 'flat-machine-press',
    name: 'Press plano máquina',
    equipment: 'Máquina',
    muscle: 'Pecho',
  },
  {
    id: 'flat-db-press',
    name: 'Press plano mancuernas',
    equipment: 'Mancuerna',
    muscle: 'Pecho',
  },
  {
    id: 'chest-fly-machine',
    name: 'Aperturas de pecho',
    equipment: 'Máquina',
    muscle: 'Pecho',
  },
  {
    id: 'incline-machine-press',
    name: 'Press inclinado máquina',
    equipment: 'Máquina',
    muscle: 'Pecho',
  },
  {
    id: 'pull-ups',
    name: 'Dominadas',
    equipment: 'Peso corporal',
    muscle: 'Espalda',
  },
  {
    id: 'lat-pulldown',
    name: 'Jalón al pecho',
    equipment: 'Máquina',
    muscle: 'Espalda',
  },
  {
    id: 'barbell-row',
    name: 'Remo con barra',
    equipment: 'Barra',
    muscle: 'Espalda',
  },
  {
    id: 'seated-cable-row',
    name: 'Remo en polea',
    equipment: 'Cable',
    muscle: 'Espalda',
  },
  {
    id: 'machine-row',
    name: 'Remo en máquina',
    equipment: 'Máquina',
    muscle: 'Espalda',
  },
  {
    id: 'unilateral-lat-pulldown',
    name: 'Dorsal convergente unilateral',
    equipment: 'Máquina',
    muscle: 'Espalda',
  },
  {
    id: 'cable-pulldown',
    name: 'Jalón con polea',
    equipment: 'Máquina',
    muscle: 'Espalda',
  },
  {
    id: 'dumbbell-row',
    name: 'Remo con mancuernas',
    equipment: 'Mancuerna',
    muscle: 'Espalda',
  },
  {
    id: 'underhand-machine-row',
    name: 'Remo supino',
    equipment: 'Máquina',
    muscle: 'Espalda',
  },
  {
    id: 'squat',
    name: 'Sentadilla',
    equipment: 'Barra',
    muscle: 'Piernas',
  },
  {
    id: 'leg-press',
    name: 'Prensa de piernas',
    equipment: 'Máquina',
    muscle: 'Piernas',
  },
  {
    id: 'leg-extension',
    name: 'Extensión de piernas',
    equipment: 'Máquina',
    muscle: 'Piernas',
  },
  {
    id: 'leg-curl',
    name: 'Curl femoral',
    equipment: 'Máquina',
    muscle: 'Piernas',
  },
  {
    id: 'calf-raise',
    name: 'Elevación de talones',
    equipment: 'Máquina',
    muscle: 'Piernas',
  },
  {
    id: 'machine-hip-thrust',
    name: 'Hip thrust en máquina',
    equipment: 'Máquina',
    muscle: 'Piernas',
  },
  {
    id: 'hip-abduction-machine',
    name: 'Abducción de cadera',
    equipment: 'Máquina',
    muscle: 'Piernas',
  },
  {
    id: 'machine-adductors',
    name: 'Aductores máquina',
    equipment: 'Máquina',
    muscle: 'Piernas',
  },
  {
    id: 'overhead-press',
    name: 'Press militar',
    equipment: 'Barra',
    muscle: 'Hombros',
  },
  {
    id: 'lateral-raise',
    name: 'Elevaciones laterales',
    equipment: 'Mancuerna',
    muscle: 'Hombros',
  },
  {
    id: 'face-pulls',
    name: 'Face pulls',
    equipment: 'Cable',
    muscle: 'Hombros',
  },
  {
    id: 'seated-db-overhead-press',
    name: 'Press militar mancuernas',
    equipment: 'Mancuerna',
    muscle: 'Hombros',
  },
  {
    id: 'bicep-curl-db',
    name: 'Curl de bíceps',
    equipment: 'Mancuerna',
    muscle: 'Brazos',
  },
  {
    id: 'tricep-pushdown',
    name: 'Tríceps en polea',
    equipment: 'Cable',
    muscle: 'Brazos',
  },
  {
    id: 'hammer-curl',
    name: 'Curl martillo',
    equipment: 'Mancuerna',
    muscle: 'Brazos',
  },
  {
    id: 'overhead-cable-tricep-extension',
    name: 'Extensión de tríceps tras nuca en polea',
    equipment: 'Cable',
    muscle: 'Brazos',
  },
  {
    id: 'machine-tricep-extension',
    name: 'Extensión de tríceps',
    equipment: 'Máquina',
    muscle: 'Brazos',
  },
  {
    id: 'machine-bicep-curl',
    name: 'Curl de bíceps en máquina',
    equipment: 'Máquina',
    muscle: 'Brazos',
  },
]

// Conservar las identidades de la biblioteca original y los historiales anteriores.
const reference: Record<string, string> = {
  'incline-db-press': 'incline-dumbbell-press',
  'cable-fly': 'cable-crossover',
  'flat-machine-press': 'chest-press-machine',
  'flat-db-press': 'dumbbell-chest-press',
  'chest-fly-machine': 'pec-deck',
  'incline-machine-press': 'plate-loaded-incline-chest-press',
  'pull-ups': 'pull-up',
  'barbell-row': 'bent-over-row',
  'unilateral-lat-pulldown': 'machine-high-row',
  'cable-pulldown': 'lat-pulldown',
  'underhand-machine-row': 'machine-row',
  'calf-raise': 'standing-calf-raise-machine',
  'machine-hip-thrust': 'hip-thrust-machine',
  'machine-adductors': 'hip-adduction-machine',
  'lateral-raise': 'lateral-raises',
  'seated-db-overhead-press': 'dumbbell-shoulder-press',
  'bicep-curl-db': 'biceps-curl',
  'tricep-pushdown': 'tricep-pushdowns',
  'hammer-curl': 'hammer-curls',
  'overhead-cable-tricep-extension': 'cable-overhead-triceps-extension',
  'machine-tricep-extension': 'machine-triceps-extension',
  'machine-bicep-curl': 'machine-preacher-curl',
}
export const related = new Set([
  'flat-machine-press',
  'unilateral-lat-pulldown',
  'cable-pulldown',
  'underhand-machine-row',
])
export const musclesEs: Record<string, string> = {
  core: 'Abdominales',
  obliques: 'Oblicuos',
  glutes: 'Glúteos',
  hamstrings: 'Isquiotibiales',
  quads: 'Cuádriceps',
  shoulders: 'Deltoides',
  chest: 'Pectorales',
  back: 'Espalda',
  biceps: 'Bíceps',
  forearms: 'Antebrazos',
  calves: 'Gemelos',
  tibialis: 'Tibial anterior',
  triceps: 'Tríceps',
  lats: 'Dorsales',
  lower_back: 'Lumbares',
  traps: 'Trapecios',
  neck: 'Cuello',
  adductors: 'Aductores',
  abductors: 'Abductores',
}
const groups: Record<string, string> = {
  core: 'Core',
  obliques: 'Core',
  glutes: 'Piernas',
  hamstrings: 'Piernas',
  quads: 'Piernas',
  calves: 'Piernas',
  tibialis: 'Piernas',
  adductors: 'Piernas',
  abductors: 'Piernas',
  chest: 'Pecho',
  back: 'Espalda',
  lower_back: 'Espalda',
  lats: 'Espalda',
  traps: 'Espalda',
  neck: 'Hombros',
  shoulders: 'Hombros',
  biceps: 'Brazos',
  triceps: 'Brazos',
  forearms: 'Brazos',
}
const artByKey = new Map(illustrations.map((g) => [g.id, g]))
export const guide = (ex: Exercise) => artByKey.get(reference[ex.id] || ex.id)
const used = new Set(originalCatalog.filter((e) => !related.has(e.id)).map((e) => guide(e)?.id))
export const catalog: Exercise[] = [
  ...originalCatalog,
  ...illustrations
    .filter((x) => !used.has(x.id))
    .map((g) => ({
      id: g.id,
      name: g.name,
      muscle: g.id === 'deadlift' ? 'Espalda' : groups[g.primary[0]],
      equipment: g.equipment.find((e) => e !== 'Soporte para barra') || g.equipment[0] || 'Peso corporal',
    })),
]
const synonyms: Record<string, string[]> = {
  'tricep-pushdown': ['Tricep pushdown', 'Extensiones de tríceps en polea'],
  'overhead-cable-tricep-extension': ['Triceps trasnuca polea'],
  'machine-bicep-curl': ['Curl bíceps máquina'],
  'bench-press': ['banca plana', 'press plano barra'],
  'pull-ups': ['dominada prona'],
  'chest-fly-machine': ['peck deck', 'pec deck'],
  'romanian-deadlift': ['RDL'],
  'hip-thrusts': ['empuje de cadera'],
  squat: ['sentadillas', 'sentadilla con barra'],
  'face-pulls': ['facepull'],
  'push-up': ['lagartijas', 'flexión'],
  'suspension-row': ['remo TRX'],
  'bulgarian-split-squat': ['búlgaras'],
  'leg-extension': ['extensiones de cuádriceps'],
  deadlift: ['peso muerto convencional'],
  'lat-pulldown': ['jalones al pecho'],
}
const aliases = new Map<string, Exercise>()
const searchable = new Map<string, string>()
for (const ex of catalog) {
  const g = guide(ex)!
  const names = [
    ex.name,
    ...(synonyms[ex.id] || []),
    ...(!related.has(ex.id) ? [g.id, g.name, ...g.aka] : []),
  ]
  for (const name of names) if (!aliases.has(norm(name))) aliases.set(norm(name), ex)
  searchable.set(
    ex.id,
    norm(
      [
        ...names,
        ex.muscle,
        ex.equipment,
        ...g.equipment,
        ...g.primary.map((k) => musclesEs[k]),
        g.equipment.includes('Polea') ? 'Cable' : '',
        g.equipment.includes('Multipower') ? 'Smith' : '',
        g.equipment.includes('Cintas de suspensión') ? 'TRX' : '',
        g.equipment.includes('Mancuerna') ? 'mancuernas' : '',
        g.equipment.includes('Kettlebell') ? 'pesa rusa' : '',
        g.equipment.length === 0 ? 'sin material calistenia' : '',
      ].join(' '),
    ),
  )
}
export const byAlias = (name: string) => aliases.get(norm(name))
export function matchesExercise(ex: Exercise, query: string) {
  const key = searchable.get(ex.id) ?? norm([ex.name, ex.muscle, ex.equipment].join(' '))
  return norm(query)
    .split(' ')
    .every(
      (t) =>
        ['de', 'en', 'con', 'el', 'la', 'los', 'las'].includes(t) ||
        key.includes(t) ||
        (t.length > 4 && t.endsWith('s') && key.includes(t.slice(0, -1))),
    )
}
