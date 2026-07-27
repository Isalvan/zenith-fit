export const EXERCISES = {
  PECHO: [
    { id: 'bench-press', name: 'PRESS DE BANCA', type: 'BARRA', muscle: 'PECHO' },
    { id: 'incline-db-press', name: 'PRESS INCLINADO MANCUERNAS', type: 'MANCUERNA', muscle: 'PECHO' },
    { id: 'cable-fly', name: 'CRUCES EN POLEA', type: 'CABLE', muscle: 'PECHO' },
    { id: 'chest-press-machine', name: 'PRESS PECHO MÁQUINA', type: 'MÁQUINA', muscle: 'PECHO' }
  ],
  ESPALDA: [
    { id: 'pull-ups', name: 'DOMINADAS', type: 'PESO CORPORAL', muscle: 'ESPALDA' },
    { id: 'lat-pulldown', name: 'JALÓN AL PECHO', type: 'MÁQUINA', muscle: 'ESPALDA' },
    { id: 'barbell-row', name: 'REMO CON BARRA', type: 'BARRA', muscle: 'ESPALDA' },
    { id: 'seated-cable-row', name: 'REMO EN POLEA', type: 'CABLE', muscle: 'ESPALDA' }
  ],
  PIERNAS: [
    { id: 'squat', name: 'SENTADILLA', type: 'BARRA', muscle: 'PIERNAS' },
    { id: 'leg-press', name: 'PRENSA DE PIERNAS', type: 'MÁQUINA', muscle: 'PIERNAS' },
    { id: 'leg-extension', name: 'EXTENSIÓN DE PIERNAS', type: 'MÁQUINA', muscle: 'PIERNAS' },
    { id: 'leg-curl', name: 'CURL FEMORAL', type: 'MÁQUINA', muscle: 'PIERNAS' },
    { id: 'calf-raise', name: 'ELEVACIÓN DE TALONES', type: 'MÁQUINA', muscle: 'PIERNAS' }
  ],
  HOMBROS: [
    { id: 'overhead-press', name: 'PRESS MILITAR', type: 'BARRA', muscle: 'HOMBROS' },
    { id: 'lateral-raise', name: 'ELEVACIONES LATERALES', type: 'MANCUERNA', muscle: 'HOMBROS' },
    { id: 'face-pulls', name: 'FACE PULLS', type: 'CABLE', muscle: 'HOMBROS' }
  ],
  BRAZOS: [
    { id: 'bicep-curl-db', name: 'CURL DE BICEPS', type: 'MANCUERNA', muscle: 'BRAZOS' },
    { id: 'tricep-pushdown', name: 'TRICEP PUSHDOWN', type: 'CABLE', muscle: 'BRAZOS' },
    { id: 'hammer-curl', name: 'CURL MARTILLO', type: 'MANCUERNA', muscle: 'BRAZOS' }
  ],
  CORE: []
};

export const CATEGORIES = Object.keys(EXERCISES);
