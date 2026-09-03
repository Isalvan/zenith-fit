import { describe, test, expect } from 'vitest';
import {
  normalizeExerciseString,
  resolveExercise,
  getCanonicalExerciseId,
  getCanonicalDisplayName,
  getExerciseGroupingKey,
  canonicalizeExerciseSnapshot,
  applySelectedExerciseOption,
  deduplicateCustomExercises,
  isBaseExercise
} from '../exerciseResolution';
import { EXERCISES } from '../../db/exercises';
import { getExerciseVisual } from '../../db/exerciseVisuals';
import { buildMergedWorkoutData } from '../mergeHelpers';
import { generateExportData } from '../exportHelpers';

describe('Exercise Resolution and Identity Architecture', () => {
  // 1. Normalización de nombres (acentos, mayúsculas/minúsculas, espacios)
  test('1. Normalización de nombres es robusta contra acentos, mayúsculas y espacios irregulares', () => {
    expect(normalizeExerciseString('  press   plano  ')).toBe('PRESS PLANO');
    expect(normalizeExerciseString('Extensión de Tríceps')).toBe('EXTENSION DE TRICEPS');
    expect(normalizeExerciseString('   abducción   de   cadera   ')).toBe('ABDUCCION DE CADERA');
    expect(normalizeExerciseString('JALÓN AL PECHO')).toBe('JALON AL PECHO');
  });

  // 2. Catálogo base ampliado contiene 35 ejercicios estables
  test('2. Catálogo base contiene 35 ejercicios semánticos y estables', () => {
    const allBase = Object.values(EXERCISES).flat();
    expect(allBase).toHaveLength(35);

    // Todos los base tienen un exerciseId semántico definido
    allBase.forEach(ex => {
      expect(ex.exerciseId).toBeDefined();
      expect(typeof ex.exerciseId).toBe('string');
      expect(ex.exerciseId.length).toBeGreaterThan(2);
      expect(ex.name).toBeDefined();
      expect(ex.muscle).toBeDefined();
      expect(ex.type).toBeDefined();
      expect(isBaseExercise(ex)).toBe(true);
    });
  });

  // 3. Resolución por exerciseId
  test('3. Resolución mediante exerciseId válido del catálogo', () => {
    const res = resolveExercise({ exerciseId: 'flat-db-press', name: 'NOMBRE VIEJO', muscle: 'PECHO', type: 'MANCUERNA' });
    expect(res.isBase).toBe(true);
    expect(res.exerciseId).toBe('flat-db-press');
    expect(res.name).toBe('PRESS PLANO MANCUERNAS');
    expect(res.muscle).toBe('PECHO');
    expect(res.type).toBe('MANCUERNA');
    expect(getCanonicalExerciseId('PRESS PLANO')).toBe('flat-db-press');
  });

  // 4. Resolución de alias confirmados
  test('4. Resolución mediante alias confirmados hacia los ejercicios base', () => {
    // PRESS PLANO -> flat-db-press (PRESS PLANO MANCUERNAS)
    const resPlano = resolveExercise('PRESS PLANO');
    expect(resPlano.isBase).toBe(true);
    expect(resPlano.exerciseId).toBe('flat-db-press');
    expect(resPlano.name).toBe('PRESS PLANO MANCUERNAS');
    expect(getCanonicalDisplayName('press plano')).toBe('PRESS PLANO MANCUERNAS');

    // ABDUCTORES MÁQUINA -> machine-adductors (ADUCTORES MÁQUINA)
    const resAductores = resolveExercise('Abductores Máquina');
    expect(resAductores.isBase).toBe(true);
    expect(resAductores.exerciseId).toBe('machine-adductors');
    expect(resAductores.name).toBe('ADUCTORES MÁQUINA');
    expect(getCanonicalDisplayName('abductores maquina')).toBe('ADUCTORES MÁQUINA');
  });

  // 5. Separación estricta de ejercicios confirmados como diferentes
  test('5. No fusiona ejercicios confirmados como diferentes', () => {
    // JALÓN AL PECHO vs JALÓN CON POLEA
    const jalonPecho = resolveExercise('JALÓN AL PECHO');
    const jalonPolea = resolveExercise('JALÓN CON POLEA');
    expect(jalonPecho.exerciseId).toBe('lat-pulldown');
    expect(jalonPolea.exerciseId).toBe('cable-pulldown');
    expect(jalonPecho.exerciseId).not.toBe(jalonPolea.exerciseId);

    // PRESS PECHO MÁQUINA vs PRESS PLANO MÁQUINA
    const pressPechoMq = resolveExercise('PRESS PECHO MÁQUINA');
    const pressPlanoMq = resolveExercise('PRESS PLANO MÁQUINA');
    expect(pressPechoMq.exerciseId).toBe('chest-press-machine');
    expect(pressPlanoMq.exerciseId).toBe('flat-machine-press');
    expect(pressPechoMq.exerciseId).not.toBe(pressPlanoMq.exerciseId);

    // ABDUCCIÓN DE CADERA vs ADUCTORES MÁQUINA
    const abduccionCadera = resolveExercise('ABDUCCIÓN DE CADERA');
    const aductoresMq = resolveExercise('ADUCTORES MÁQUINA');
    expect(abduccionCadera.exerciseId).toBe('hip-abduction-machine');
    expect(aductoresMq.exerciseId).toBe('machine-adductors');
    expect(abduccionCadera.exerciseId).not.toBe(aductoresMq.exerciseId);
  });

  // 6. Agrupación conjunta de nombre antiguo y canónico
  test('6. Un entreno antiguo con PRESS PLANO y uno nuevo con PRESS PLANO MANCUERNAS comparten la misma groupingKey', () => {
    const keyOld = getExerciseGroupingKey('PRESS PLANO');
    const keyNew = getExerciseGroupingKey('PRESS PLANO MANCUERNAS');
    const keyById = getExerciseGroupingKey({ exerciseId: 'flat-db-press' });

    expect(keyOld).toBe('flat-db-press');
    expect(keyNew).toBe('flat-db-press');
    expect(keyById).toBe('flat-db-press');
  });

  // 7. Compatibilidad con ejercicios desconocidos
  test('7. Ejercicio personalizado desconocido permanece intacto y obtiene clave de agrupación estable', () => {
    const unknownEx = {
      id: 'doc_firestore_custom_123',
      name: 'ELEVACIÓN EN Y POLEA BAJA',
      muscle: 'HOMBROS',
      type: 'CABLE'
    };

    const res = resolveExercise(unknownEx);
    expect(res.isBase).toBe(false);
    expect(res.isCustomUnknown).toBe(true);
    expect(res.name).toBe('ELEVACIÓN EN Y POLEA BAJA');
    // Prioriza ID de Firestore si no es numérico/temporal de UI
    expect(res.exerciseId).toBe('doc_firestore_custom_123');

    // Clave de agrupación usa el doc ID real
    expect(getExerciseGroupingKey(unknownEx)).toBe('doc_firestore_custom_123');

    // Si viene solo con nombre sin id, genera custom-{slug} como clave provisional sin romper
    const keyNameOnly = getExerciseGroupingKey('Curl Martillo Banco Scott Inclinado');
    expect(keyNameOnly).toBe('custom-curl-martillo-banco-scott-inclinado');
  });

  // 8. canonicalizeExerciseSnapshot conserva sets, alternativas, dropsets y timestamps intactos
  test('8. canonicalizeExerciseSnapshot conserva sets, alternativas, dropsets y timestamps intactos', () => {
    const complexExercise = {
      id: 1725394857283, // timestamp temporal de interfaz
      name: 'PRESS PLANO', // alias antiguo
      muscle: 'PECHO',
      type: 'BARRA',
      mainName: 'PRESS PLANO',
      mainMuscle: 'PECHO',
      mainType: 'BARRA',
      alternatives: [
        { name: 'PRESS DE BANCA', muscle: 'PECHO', type: 'BARRA' },
        { name: 'ABDUCTORES MÁQUINA', muscle: 'PIERNAS', type: 'MÁQUINA' }
      ],
      sets: [
        {
          id: 'set-uuid-1',
          setKind: 'normal',
          setType: 'W',
          weight: 40,
          reps: 10,
          rpe: 6,
          targetRpe: 6,
          timestamp: '18:15:30',
          drops: []
        },
        {
          id: 'set-uuid-2',
          setKind: 'dropset',
          setType: 'F',
          weight: 90,
          reps: 8,
          rpe: 10,
          targetRpe: 0,
          timestamp: '18:22:10',
          drops: [
            { id: 'drop-1', weight: 70, reps: 6, rpe: 10, targetRpe: 0 },
            { id: 'drop-2', weight: 50, reps: 8, rpe: 10, targetRpe: 0 }
          ]
        }
      ]
    };

    const canonical = canonicalizeExerciseSnapshot(complexExercise);

    // Debe resolver exerciseId canónico y nombre representativo
    expect(canonical.exerciseId).toBe('flat-db-press');
    expect(canonical.name).toBe('PRESS PLANO MANCUERNAS');
    expect(canonical.muscle).toBe('PECHO');
    expect(canonical.type).toBe('MANCUERNA');

    // id temporal de UI intacto
    expect(canonical.id).toBe(1725394857283);

    // main y alternatives canonicalizados
    expect(canonical.mainExerciseId).toBe('flat-db-press');
    expect(canonical.mainName).toBe('PRESS PLANO MANCUERNAS');
    expect(canonical.alternatives).toHaveLength(2);
    expect(canonical.alternatives[0].exerciseId).toBe('bench-press');
    expect(canonical.alternatives[0].name).toBe('PRESS DE BANCA');
    expect(canonical.alternatives[1].exerciseId).toBe('machine-adductors');
    expect(canonical.alternatives[1].name).toBe('ADUCTORES MÁQUINA');

    // Series intactas sin mutaciones
    expect(canonical.sets).toHaveLength(2);
    expect(canonical.sets[0].weight).toBe(40);
    expect(canonical.sets[0].targetRpe).toBe(6);
    expect(canonical.sets[0].timestamp).toBe('18:15:30');

    expect(canonical.sets[1].setKind).toBe('dropset');
    expect(canonical.sets[1].weight).toBe(90);
    expect(canonical.sets[1].targetRpe).toBe(0);
    expect(canonical.sets[1].drops).toHaveLength(2);
    expect(canonical.sets[1].drops[0].weight).toBe(70);
    expect(canonical.sets[1].drops[0].targetRpe).toBe(0);
  });

  // 9. Deduplicación entre base y personalizados
  test('9. deduplicateCustomExercises filtra personalizados que pertenezcan a la base o alias', () => {
    const customList = [
      { id: 'c1', name: 'PRESS PLANO', muscle: 'PECHO' }, // alias a flat-db-press -> debe ocultarse
      { id: 'c2', name: 'HIP THRUST EN MÁQUINA', muscle: 'PIERNAS' }, // base -> debe ocultarse
      { id: 'c3', name: 'MI EJERCICIO NUEVO SECRETO', muscle: 'ESPALDA' } // desconocido -> debe conservarse
    ];

    const deduplicated = deduplicateCustomExercises(customList);
    expect(deduplicated).toHaveLength(1);
    expect(deduplicated[0].name).toBe('MI EJERCICIO NUEVO SECRETO');
  });

  // 10. Referencias visuales funcionan con IDs y nombres antiguos
  test('10. getExerciseVisual resuelve imágenes tanto por ID canónico como por nombre y alias', () => {
    const visualById = getExerciseVisual({ exerciseId: 'flat-db-press' });
    const visualByOldName = getExerciseVisual('PRESS PLANO');
    const visualByCanonName = getExerciseVisual('PRESS PLANO MANCUERNAS');

    expect(visualById).not.toBeNull();
    expect(visualByOldName).not.toBeNull();
    expect(visualByCanonName).not.toBeNull();
    expect(visualById.sourceId).toBe('dumbbell-bench-press');
    expect(visualByOldName.sourceId).toBe('dumbbell-bench-press');
  });

  // 11. buildMergedWorkoutData conserva exerciseId al fusionar entrenamientos
  test('11. buildMergedWorkoutData conserva exerciseId al fusionar', () => {
    const workoutA = {
      name: 'A',
      exercises: [
        {
          exerciseId: 'bench-press',
          name: 'PRESS DE BANCA',
          muscle: 'PECHO',
          type: 'BARRA',
          sets: [{ setKind: 'normal', setType: 'R', weight: 80, reps: 10, rpe: 8 }]
        }
      ]
    };
    const workoutB = {
      name: 'B',
      exercises: [
        {
          exerciseId: 'bench-press',
          name: 'PRESS DE BANCA',
          muscle: 'PECHO',
          type: 'BARRA',
          sets: [{ setKind: 'normal', setType: 'R', weight: 85, reps: 8, rpe: 9 }]
        }
      ]
    };

    const merged = buildMergedWorkoutData({
      workoutA,
      workoutB,
      mergedExercises: [
        {
          exerciseId: 'bench-press',
          name: 'PRESS DE BANCA',
          muscle: 'PECHO',
          type: 'BARRA',
          sets: workoutA.exercises[0].sets
        }
      ]
    });

    expect(merged.exercises[0].exerciseId).toBe('bench-press');
    expect(merged.exercises[0].name).toBe('PRESS DE BANCA');
  });

  // 12. generateExportData agrupa PRs entre alias histórico y nombre canónico
  test('12. generateExportData agrupa PRs unificados entre PRESS PLANO y PRESS PLANO MANCUERNAS', () => {
    const workouts = [
      {
        createdAt: new Date('2026-01-01T10:00:00Z'),
        sessionType: 'strength',
        exercises: [
          {
            name: 'PRESS PLANO', // antiguo
            sets: [{ setKind: 'normal', setType: 'R', weight: 24, reps: 10, rpe: 8 }]
          }
        ]
      },
      {
        createdAt: new Date('2026-02-01T10:00:00Z'),
        sessionType: 'strength',
        exercises: [
          {
            exerciseId: 'flat-db-press',
            name: 'PRESS PLANO MANCUERNAS', // nuevo
            sets: [{ setKind: 'normal', setType: 'R', weight: 30, reps: 8, rpe: 9 }]
          }
        ]
      }
    ];

    const exportData = generateExportData(workouts);
    // Deben haberse agrupado bajo 'PRESS PLANO MANCUERNAS'
    const prs = exportData.resumen_historico.prs_historicos;
    expect(prs['PRESS PLANO MANCUERNAS']).toBeDefined();
    expect(prs['PRESS PLANO']).toBeUndefined();
    // El peso máximo histórico debe ser 30kg (del segundo entreno)
    expect(prs['PRESS PLANO MANCUERNAS'].peso_max_kg).toBe(30);
  });

  test('13. cambiar de alternativa sustituye exerciseId y conserva series e id de UI', () => {
    const slot = {
      id: 123456,
      exerciseId: 'bench-press',
      mainExerciseId: 'bench-press',
      name: 'PRESS DE BANCA',
      muscle: 'PECHO',
      type: 'BARRA',
      sets: [{ weight: 60, reps: 6 }]
    };
    const alternative = applySelectedExerciseOption(slot, {
      exerciseId: 'incline-db-press',
      name: 'PRESS INCLINADO MANCUERNAS',
      muscle: 'PECHO',
      type: 'MANCUERNA'
    }, 0);
    expect(alternative.exerciseId).toBe('incline-db-press');
    expect(alternative.name).toBe('PRESS INCLINADO MANCUERNAS');
    expect(alternative.id).toBe(123456);
    expect(alternative.sets).toEqual(slot.sets);

    const main = applySelectedExerciseOption(alternative, {
      exerciseId: slot.mainExerciseId,
      name: 'PRESS DE BANCA',
      muscle: 'PECHO',
      type: 'BARRA'
    }, null);
    expect(main.exerciseId).toBe('bench-press');
    expect(main.name).toBe('PRESS DE BANCA');
  });
});
