export const EXERCISES = {
  PECHO: [
    { exerciseId: 'bench-press', id: 'bench-press', name: 'PRESS DE BANCA', type: 'BARRA', muscle: 'PECHO' },
    { exerciseId: 'incline-db-press', id: 'incline-db-press', name: 'PRESS INCLINADO MANCUERNAS', type: 'MANCUERNA', muscle: 'PECHO' },
    { exerciseId: 'cable-fly', id: 'cable-fly', name: 'CRUCES EN POLEA', type: 'CABLE', muscle: 'PECHO' },
    { exerciseId: 'chest-press-machine', id: 'chest-press-machine', name: 'PRESS PECHO MÁQUINA', type: 'MÁQUINA', muscle: 'PECHO' },
    { exerciseId: 'flat-machine-press', id: 'flat-machine-press', name: 'PRESS PLANO MÁQUINA', type: 'MÁQUINA', muscle: 'PECHO' },
    { exerciseId: 'flat-db-press', id: 'flat-db-press', name: 'PRESS PLANO MANCUERNAS', type: 'MANCUERNA', muscle: 'PECHO' },
    { exerciseId: 'chest-fly-machine', id: 'chest-fly-machine', name: 'APERTURAS DE PECHO', type: 'MÁQUINA', muscle: 'PECHO' },
    { exerciseId: 'incline-machine-press', id: 'incline-machine-press', name: 'PRESS INCLINADO MÁQUINA', type: 'MÁQUINA', muscle: 'PECHO' }
  ],
  ESPALDA: [
    { exerciseId: 'pull-ups', id: 'pull-ups', name: 'DOMINADAS', type: 'PESO CORPORAL', muscle: 'ESPALDA' },
    { exerciseId: 'lat-pulldown', id: 'lat-pulldown', name: 'JALÓN AL PECHO', type: 'MÁQUINA', muscle: 'ESPALDA' },
    { exerciseId: 'barbell-row', id: 'barbell-row', name: 'REMO CON BARRA', type: 'BARRA', muscle: 'ESPALDA' },
    { exerciseId: 'seated-cable-row', id: 'seated-cable-row', name: 'REMO EN POLEA', type: 'CABLE', muscle: 'ESPALDA' },
    { exerciseId: 'machine-row', id: 'machine-row', name: 'REMO EN MÁQUINA', type: 'MÁQUINA', muscle: 'ESPALDA' },
    { exerciseId: 'unilateral-lat-pulldown', id: 'unilateral-lat-pulldown', name: 'DORSAL CONVERGENTE UNILATERAL', type: 'MÁQUINA', muscle: 'ESPALDA' },
    { exerciseId: 'cable-pulldown', id: 'cable-pulldown', name: 'JALÓN CON POLEA', type: 'MÁQUINA', muscle: 'ESPALDA' },
    { exerciseId: 'dumbbell-row', id: 'dumbbell-row', name: 'REMO CON MANCUERNAS', type: 'MANCUERNA', muscle: 'ESPALDA' },
    { exerciseId: 'underhand-machine-row', id: 'underhand-machine-row', name: 'REMO SUPINO', type: 'MÁQUINA', muscle: 'ESPALDA' }
  ],
  PIERNAS: [
    { exerciseId: 'squat', id: 'squat', name: 'SENTADILLA', type: 'BARRA', muscle: 'PIERNAS' },
    { exerciseId: 'leg-press', id: 'leg-press', name: 'PRENSA DE PIERNAS', type: 'MÁQUINA', muscle: 'PIERNAS' },
    { exerciseId: 'leg-extension', id: 'leg-extension', name: 'EXTENSIÓN DE PIERNAS', type: 'MÁQUINA', muscle: 'PIERNAS' },
    { exerciseId: 'leg-curl', id: 'leg-curl', name: 'CURL FEMORAL', type: 'MÁQUINA', muscle: 'PIERNAS' },
    { exerciseId: 'calf-raise', id: 'calf-raise', name: 'ELEVACIÓN DE TALONES', type: 'MÁQUINA', muscle: 'PIERNAS' },
    { exerciseId: 'machine-hip-thrust', id: 'machine-hip-thrust', name: 'HIP THRUST EN MÁQUINA', type: 'MÁQUINA', muscle: 'PIERNAS' },
    { exerciseId: 'hip-abduction-machine', id: 'hip-abduction-machine', name: 'ABDUCCIÓN DE CADERA', type: 'MÁQUINA', muscle: 'PIERNAS' },
    { exerciseId: 'machine-adductors', id: 'machine-adductors', name: 'ADUCTORES MÁQUINA', type: 'MÁQUINA', muscle: 'PIERNAS' }
  ],
  HOMBROS: [
    { exerciseId: 'overhead-press', id: 'overhead-press', name: 'PRESS MILITAR', type: 'BARRA', muscle: 'HOMBROS' },
    { exerciseId: 'lateral-raise', id: 'lateral-raise', name: 'ELEVACIONES LATERALES', type: 'MANCUERNA', muscle: 'HOMBROS' },
    { exerciseId: 'face-pulls', id: 'face-pulls', name: 'FACE PULLS', type: 'CABLE', muscle: 'HOMBROS' },
    { exerciseId: 'seated-db-overhead-press', id: 'seated-db-overhead-press', name: 'PRESS MILITAR MANCUERNAS', type: 'MANCUERNA', muscle: 'HOMBROS' }
  ],
  BRAZOS: [
    { exerciseId: 'bicep-curl-db', id: 'bicep-curl-db', name: 'CURL DE BICEPS', type: 'MANCUERNA', muscle: 'BRAZOS' },
    { exerciseId: 'tricep-pushdown', id: 'tricep-pushdown', name: 'TRICEP PUSHDOWN', type: 'CABLE', muscle: 'BRAZOS' },
    { exerciseId: 'hammer-curl', id: 'hammer-curl', name: 'CURL MARTILLO', type: 'MANCUERNA', muscle: 'BRAZOS' },
    { exerciseId: 'overhead-cable-tricep-extension', id: 'overhead-cable-tricep-extension', name: 'TRICEPS TRASNUCA POLEA', type: 'CABLE', muscle: 'BRAZOS' },
    { exerciseId: 'machine-tricep-extension', id: 'machine-tricep-extension', name: 'EXTENSIÓN DE TRICEPS', type: 'MÁQUINA', muscle: 'BRAZOS' },
    { exerciseId: 'machine-bicep-curl', id: 'machine-bicep-curl', name: 'CURL BÍCEPS MÁQUINA', type: 'MÁQUINA', muscle: 'BRAZOS' }
  ],
  CORE: []
};

export const CATEGORIES = Object.keys(EXERCISES);
