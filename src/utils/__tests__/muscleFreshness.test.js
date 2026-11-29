import { describe, it, expect } from 'vitest';
import {
  getDaysSinceStimulus,
  getChainImbalance,
  getExerciseMuscleGroup,
  isEffectiveSet,
} from '../muscleFreshness';

describe('muscleFreshness', () => {
  const refDate = new Date('2026-10-22T12:00:00Z'); // 2026-10-22

  describe('getDaysSinceStimulus', () => {
    it('cubre los criterios de aceptación: grupo trabajado hoy (0), a los 12 días, nunca trabajado, calentamiento ignorado y fecha efectiva por date', () => {
      const workouts = [
        // 1. Grupo trabajado hoy (0 días): PECHO con serie efectiva
        {
          id: 'w-today',
          date: '2026-10-22',
          createdAt: '2026-10-22T08:00:00Z',
          exercises: [
            {
              name: 'PRESS DE BANCA',
              sets: [{ setType: 'R', weight: 80, reps: 8 }],
            },
          ],
        },
        // 2. Grupo trabajado a los 12 días: ESPALDA
        // 2026-10-22 - 12 días = 2026-10-10
        {
          id: 'w-12days',
          date: '2026-10-10',
          createdAt: '2026-10-10T10:00:00Z',
          exercises: [
            {
              name: 'DOMINADAS',
              sets: [{ setType: 'R', reps: 10 }],
            },
          ],
        },
        // 3. Calentamiento no cuenta como estímulo:
        // PIERNAS solo tiene una serie con setType === 'W' hoy (2026-10-22)
        {
          id: 'w-warmup',
          date: '2026-10-22',
          createdAt: '2026-10-22T09:00:00Z',
          exercises: [
            {
              name: 'SENTADILLA',
              sets: [{ setType: 'W', weight: 20, reps: 15 }],
            },
          ],
        },
        // 4. La fecha efectiva usa `date` aunque `createdAt` sea otra:
        // HOMBROS tiene date: 2026-10-10 (hace 12 días) pero createdAt es hoy (2026-10-22).
        // Debe contabilizar como 12 días, no 0.
        {
          id: 'w-effective-date',
          date: '2026-10-10',
          createdAt: '2026-10-22T14:00:00Z',
          exercises: [
            {
              name: 'PRESS MILITAR',
              sets: [{ setType: 'R', weight: 40, reps: 10 }],
            },
          ],
        },
      ];

      const result = getDaysSinceStimulus(workouts, refDate);

      // Criterio 1: Grupo trabajado hoy (0)
      expect(result.PECHO).toBe(0);

      // Criterio 2: Grupo trabajado a los 12 días
      expect(result.ESPALDA).toBe(12);

      // Criterio 3: Grupo nunca trabajado (devuelve null)
      expect(result.CORE).toBeNull();
      expect(result.BRAZOS).toBeNull();

      // Criterio 4: Serie de calentamiento (setType === 'W') no cuenta como estímulo
      // PIERNAS solo tuvo series 'W', por lo que no tiene estímulo efectivo y permanece null
      expect(result.PIERNAS).toBeNull();

      // Criterio 5: La fecha efectiva usa `date` aunque `createdAt` sea otra
      expect(result.HOMBROS).toBe(12);
    });

    it('toma el entreno más reciente si un grupo se trabajó varias veces', () => {
      const workouts = [
        {
          date: '2026-10-05', // 17 días
          exercises: [
            { name: 'PRESS DE BANCA', sets: [{ setType: 'R', weight: 70, reps: 10 }] },
          ],
        },
        {
          date: '2026-10-18', // 4 días
          exercises: [
            { name: 'PRESS INCLINADO MANCUERNAS', sets: [{ setType: 'R', weight: 28, reps: 8 }] },
          ],
        },
      ];

      const result = getDaysSinceStimulus(workouts, refDate);
      expect(result.PECHO).toBe(4);
    });

    it('devuelve todos los grupos en null si no hay entrenamientos', () => {
      const result = getDaysSinceStimulus([], refDate);
      expect(result).toEqual({
        PECHO: null,
        ESPALDA: null,
        PIERNAS: null,
        HOMBROS: null,
        BRAZOS: null,
        CORE: null,
      });
    });

    it('ignora entrenamientos con fecha futura respecto a now', () => {
      const workouts = [
        {
          date: '2026-10-25', // futuro
          exercises: [
            { name: 'PRESS DE BANCA', sets: [{ setType: 'R', weight: 80, reps: 8 }] },
          ],
        },
      ];
      const result = getDaysSinceStimulus(workouts, refDate);
      expect(result.PECHO).toBeNull();
    });

    it('considera series efectivas sin setType explícito como válidas', () => {
      const workouts = [
        {
          date: '2026-10-20', // 2 días
          exercises: [
            { name: 'CURL DE BICEPS', sets: [{ weight: 14, reps: 12 }] },
          ],
        },
      ];
      const result = getDaysSinceStimulus(workouts, refDate);
      expect(result.BRAZOS).toBe(2);
    });
  });

  describe('getChainImbalance', () => {
    it('detecta «Cadena posterior olvidada» cuando la posterior supera a la anterior en más de 7 días', () => {
      // Anterior: PECHO (1), HOMBROS (1), CORE (1) -> media = 1
      // Posterior: ESPALDA (10), PIERNAS (12) -> media = 11
      // Diferencia: 11 - 1 = 10 (> 7)
      const daysSince = {
        PECHO: 1,
        HOMBROS: 1,
        CORE: 1,
        ESPALDA: 10,
        PIERNAS: 12,
        BRAZOS: 2,
      };

      const imbalance = getChainImbalance(daysSince);
      expect(imbalance).not.toBeNull();
      expect(imbalance?.type).toBe('posterior');
      expect(imbalance?.message).toBe('Cadena posterior olvidada');
      expect(imbalance?.diff).toBe(10);
    });

    it('detecta «Cadena anterior olvidada» cuando la anterior supera a la posterior en más de 7 días', () => {
      // Anterior: PECHO (12), HOMBROS (11), CORE (10) -> media = 11
      // Posterior: ESPALDA (1), PIERNAS (1) -> media = 1
      // Diferencia: 1 - 11 = -10 (< -7)
      const daysSince = {
        PECHO: 12,
        HOMBROS: 11,
        CORE: 10,
        ESPALDA: 1,
        PIERNAS: 1,
        BRAZOS: 2,
      };

      const imbalance = getChainImbalance(daysSince);
      expect(imbalance).not.toBeNull();
      expect(imbalance?.type).toBe('anterior');
      expect(imbalance?.message).toBe('Cadena anterior olvidada');
      expect(imbalance?.diff).toBe(10);
    });

    it('devuelve null si la diferencia de media es menor o igual a 7 días', () => {
      const daysSince = {
        PECHO: 2,
        HOMBROS: 3,
        CORE: 2,
        ESPALDA: 6,
        PIERNAS: 7,
      };

      expect(getChainImbalance(daysSince)).toBeNull();
    });

    it('devuelve null si ambas cadenas están sin datos (todos null)', () => {
      const daysSince = {
        PECHO: null,
        HOMBROS: null,
        CORE: null,
        ESPALDA: null,
        PIERNAS: null,
      };

      expect(getChainImbalance(daysSince)).toBeNull();
    });

    it('imputa nullFallback cuando una cadena nunca ha recibido estímulo pero la otra sí', () => {
      // Anterior trabajada hoy (0, 0, 0) -> media = 0
      // Posterior nunca trabajada (null, null) -> usa nullFallback = 14
      // Diferencia = 14 - 0 = 14 (> 7) -> posterior olvidada
      const daysSince = {
        PECHO: 0,
        HOMBROS: 0,
        CORE: 0,
        ESPALDA: null,
        PIERNAS: null,
      };

      const imbalance = getChainImbalance(daysSince);
      expect(imbalance).not.toBeNull();
      expect(imbalance?.type).toBe('posterior');
      expect(imbalance?.message).toBe('Cadena posterior olvidada');
    });
  });

  describe('getExerciseMuscleGroup', () => {
    it('resuelve ejercicios base por nombre y por exerciseId', () => {
      expect(getExerciseMuscleGroup({ name: 'PRESS DE BANCA' })).toBe('PECHO');
      expect(getExerciseMuscleGroup({ name: 'press de banca' })).toBe('PECHO');
      expect(getExerciseMuscleGroup({ exerciseId: 'squat', name: 'Sentadilla libre' })).toBe('PIERNAS');
      expect(getExerciseMuscleGroup({ name: 'DOMINADAS' })).toBe('ESPALDA');
      expect(getExerciseMuscleGroup({ name: 'PRESS MILITAR' })).toBe('HOMBROS');
      expect(getExerciseMuscleGroup({ name: 'CURL DE BICEPS' })).toBe('BRAZOS');
    });

    it('respeta el músculo explícito para ejercicios personalizados', () => {
      expect(getExerciseMuscleGroup({ name: 'Plancha isométrica', muscle: 'CORE' })).toBe('CORE');
      expect(getExerciseMuscleGroup({ name: 'Elevación de piernas', muscle: 'core' })).toBe('CORE');
    });

    it('devuelve OTROS para objetos vacíos o desconocidos sin músculo', () => {
      expect(getExerciseMuscleGroup(null)).toBe('OTROS');
      expect(getExerciseMuscleGroup({})).toBe('OTROS');
      expect(getExerciseMuscleGroup({ name: 'Ejercicio inventado sin músculo' })).toBe('OTROS');
    });
  });

  describe('isEffectiveSet', () => {
    it('reconoce series normales y de fallo como efectivas', () => {
      expect(isEffectiveSet({ setType: 'R' })).toBe(true);
      expect(isEffectiveSet({ setType: 'F' })).toBe(true);
      expect(isEffectiveSet({})).toBe(true);
    });

    it('descarta series de calentamiento W', () => {
      expect(isEffectiveSet({ setType: 'W' })).toBe(false);
    });
  });
});
