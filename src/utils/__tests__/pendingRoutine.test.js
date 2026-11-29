import { describe, it, expect } from 'vitest';
import { findPendingRoutines } from '../pendingRoutine';
import { resolveWorkoutRoutine, routineMatchScore } from '../routineMatching';

const ex = (name) => ({ name, sets: [{ weight: 50, reps: 8 }] });
const ROUTINES = [
    { id: 'legs', name: 'Pierna', exercises: [ex('SENTADILLA'), ex('PRENSA DE PIERNAS'), ex('CURL FEMORAL'), ex('GEMELOS')] },
    { id: 'push', name: 'Empuje', exercises: [ex('PRESS DE BANCA'), ex('PRESS MILITAR'), ex('FONDOS')] },
    { id: 'pull', name: 'Tirón', exercises: [ex('DOMINADAS'), ex('REMO CON BARRA'), ex('CURL BÍCEPS')] }
];
const PLAN = { 1: 'legs', 3: 'push', 5: 'pull' };

describe('resolveWorkoutRoutine', () => {
    it('respeta el routineId guardado', () => {
        expect(resolveWorkoutRoutine({ routineId: 'push', routineName: 'Empuje', exercises: [] }, ROUTINES))
            .toMatchObject({ routineId: 'push', inferred: false });
    });

    it('deduce la rutina de un entreno antiguo con un 70 % o más de coincidencia, sin acentos ni mayúsculas', () => {
        const workout = { exercises: [ex('sentadilla'), ex('Prensa de piernas'), ex('curl femoral')] };
        expect(routineMatchScore(workout, ROUTINES[0])).toBe(0.75);
        expect(resolveWorkoutRoutine(workout, ROUTINES)).toMatchObject({ routineId: 'legs', routineName: 'Pierna', inferred: true });
        const pull = { exercises: [ex('Dominadas'), ex('remo con barra'), ex('curl biceps')] };
        expect(resolveWorkoutRoutine(pull, ROUTINES)?.routineId).toBe('pull');
    });

    it('no asigna nada por debajo del umbral y elige la de mayor coincidencia', () => {
        expect(resolveWorkoutRoutine({ exercises: [ex('SENTADILLA'), ex('PRESS DE BANCA')] }, ROUTINES)).toBeNull();
        const routines = [...ROUTINES, { id: 'legs2', name: 'Pierna B', exercises: [ex('SENTADILLA'), ex('PRENSA DE PIERNAS'), ex('CURL FEMORAL')] }];
        const workout = { exercises: [ex('SENTADILLA'), ex('PRENSA DE PIERNAS'), ex('CURL FEMORAL')] };
        expect(resolveWorkoutRoutine(workout, routines).routineId).toBe('legs2');
    });

    it('cuenta las alternativas de la rutina y nunca resuelve cardio', () => {
        const routine = { id: 'r', exercises: [{ name: 'PRESS DE BANCA', alternatives: [{ name: 'PRESS PLANO MANCUERNAS' }] }, ex('FONDOS')] };
        expect(routineMatchScore({ exercises: [ex('Press plano mancuernas'), ex('Fondos')] }, routine)).toBe(1);
        expect(resolveWorkoutRoutine({ sessionType: 'cardio', exercises: [] }, ROUTINES)).toBeNull();
    });
});

describe('findPendingRoutines', () => {
    it('el martes sugiere la pierna del lunes si no se hizo', () => {
        const now = new Date('2026-10-13T08:00:00Z'); // martes 13, 10:00 en Madrid
        const pending = findPendingRoutines({ plan: PLAN, workouts: [], routines: ROUTINES, now });
        expect(pending).toHaveLength(1);
        expect(pending[0]).toMatchObject({ dateId: '2026-10-12', routineId: 'legs', dayName: 'lunes' });
        expect(pending[0].routine.name).toBe('Pierna');
    });

    it('no hay pendientes si la rutina se hizo cualquier día de la semana, aunque sea un entreno antiguo sin routineId', () => {
        const now = new Date('2026-10-15T08:00:00Z'); // jueves
        const workouts = [
            { createdAt: new Date('2026-10-13T17:00:00Z'), exercises: [ex('SENTADILLA'), ex('PRENSA DE PIERNAS'), ex('CURL FEMORAL')] },
            { createdAt: new Date('2026-10-15T07:00:00Z'), routineId: 'push', exercises: [] }
        ];
        expect(findPendingRoutines({ plan: PLAN, workouts, routines: ROUTINES, now })).toEqual([]);
    });

    it('ordena de la más antigua a la más reciente y una sesión cubre un solo día', () => {
        const now = new Date('2026-10-17T08:00:00Z'); // sábado
        const plan = { 1: 'legs', 3: 'push', 4: 'legs', 5: 'pull' };
        const workouts = [{ createdAt: new Date('2026-10-16T17:00:00Z'), routineId: 'legs', exercises: [] }];
        const pending = findPendingRoutines({ plan, workouts, routines: ROUTINES, now });
        expect(pending.map((p) => `${p.dayName}:${p.routineId}`)).toEqual(['miércoles:push', 'jueves:legs', 'viernes:pull']);
    });

    it('el cardio no cuenta como rutina hecha', () => {
        const now = new Date('2026-10-13T08:00:00Z');
        const workouts = [{ createdAt: new Date('2026-10-12T08:00:00Z'), sessionType: 'cardio', routineId: 'legs' }];
        expect(findPendingRoutines({ plan: PLAN, workouts, routines: ROUTINES, now })).toHaveLength(1);
    });

    it('cambio de hora de otoño: la semana va de lunes a domingo en Madrid', () => {
        // Domingo 25 de octubre de 2026 a las 23:30 (CET): ya se aplicó el cambio de hora
        const now = new Date('2026-10-25T22:30:00Z');
        const workouts = [
            // Lunes 19, 00:30 en Madrid (CEST) — en UTC aún es domingo 18
            { createdAt: new Date('2026-10-18T22:30:00Z'), routineId: 'legs', exercises: [] },
            { createdAt: new Date('2026-10-21T17:00:00Z'), routineId: 'push', exercises: [] },
            // Lunes 26, 00:30 en Madrid: pertenece a la semana siguiente
            { createdAt: new Date('2026-10-25T23:30:00Z'), routineId: 'pull', exercises: [] }
        ];
        const pending = findPendingRoutines({ plan: PLAN, workouts, routines: ROUTINES, now });
        expect(pending.map((p) => p.routineId)).toEqual(['pull']);
        // A las 00:30 del lunes empieza otra semana: nada pendiente
        expect(findPendingRoutines({ plan: PLAN, workouts, routines: ROUTINES, now: new Date('2026-10-25T23:30:00Z') })).toEqual([]);
    });

    it('cambio de hora de primavera: un entreno del domingo a última hora no cuenta para la semana siguiente', () => {
        const now = new Date('2027-03-30T08:00:00Z'); // martes 30 de marzo de 2027, 10:00 (CEST)
        const workouts = [
            // Domingo 28, 23:30 en Madrid (CEST, +2)
            { createdAt: new Date('2027-03-28T21:30:00Z'), routineId: 'legs', exercises: [] }
        ];
        const pending = findPendingRoutines({ plan: PLAN, workouts, routines: ROUTINES, now });
        expect(pending.map((p) => `${p.dateId}:${p.routineId}`)).toEqual(['2027-03-29:legs']);
    });

    it('funciona con planes de varias semanas y sin plan no sugiere nada', () => {
        const plan = {
            weeksCount: 2, startDate: '2026-10-05',
            weeks: { 0: { 1: 'push' }, 1: { 1: 'legs' } }
        };
        const now = new Date('2026-10-13T08:00:00Z'); // semana 2 del ciclo
        expect(findPendingRoutines({ plan, routines: ROUTINES, now }).map((p) => p.routineId)).toEqual(['legs']);
        expect(findPendingRoutines({ plan: null, routines: ROUTINES, now })).toEqual([]);
    });
});
