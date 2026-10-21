import { describe, it, expect } from 'vitest';
import {
    collectExerciseEntries, getRepRangePRs, calculateDots, findClosestBodyweight,
    identifyBigLift, buildRelativeStrengthSeries
} from '../strengthMetrics';

const at = (dateId) => new Date(`${dateId}T10:00:00Z`);

describe('PRs por rango de repeticiones', () => {
    const workouts = [
        {
            createdAt: at('2026-09-01'),
            exercises: [{ name: 'Sentadilla', sets: [
                { weight: 140, reps: 3, setType: 'W' }, // calentamiento: no cuenta
                { weight: 120, reps: 3 },
                { weight: 100, reps: 8 },
                { weight: 80, reps: 12 }
            ] }]
        },
        {
            createdAt: at('2026-09-08'),
            exercises: [
                { name: 'SENTADILLA', sets: [{ weight: 120, reps: 3 }, { weight: 105, reps: 5 }, { weight: 100, reps: 2, setKind: 'dropset', drops: [{ weight: 85, reps: 10 }] }] },
                { name: 'Press de banca', sets: [{ weight: 200, reps: 1 }] }
            ]
        }
    ];

    it('da el mejor peso de 1-3, 4-8 y 9+ reps con su fecha, sin calentamientos', () => {
        const entries = collectExerciseEntries(workouts, 'squat');
        const prs = getRepRangePRs(entries);
        expect(prs.map((p) => [p.id, p.best])).toEqual([
            ['1-3', { weight: 120, reps: 3, dateId: '2026-09-01' }], // empate: gana la fecha más antigua
            ['4-8', { weight: 105, reps: 5, dateId: '2026-09-08' }],
            ['9+', { weight: 85, reps: 10, dateId: '2026-09-08' }] // los drops también cuentan
        ]);
    });

    it('deja vacío el rango sin series', () => {
        const prs = getRepRangePRs([{ weight: 50, reps: 5, dateId: '2026-01-01' }]);
        expect(prs[0].best).toBeNull();
        expect(prs[2].best).toBeNull();
    });
});

describe('fuerza relativa', () => {
    it('calcula DOTS con la fórmula masculina estándar', () => {
        expect(calculateDots(600, 80)).toBeCloseTo(413.7, 1);
        expect(calculateDots(200, 100)).toBeCloseTo(123.1, 1);
        expect(calculateDots(0, 80)).toBeNull();
        expect(calculateDots(100, null)).toBeNull();
    });

    it('elige el pesaje más cercano (a igual distancia, el anterior)', () => {
        const entries = [{ date: '2026-09-01', weight: 80 }, { date: '2026-09-05', weight: 82 }, { date: 'x', weight: 90 }];
        expect(findClosestBodyweight(entries, '2026-09-04').weight).toBe(82);
        expect(findClosestBodyweight(entries, '2026-09-03').weight).toBe(80);
        expect(findClosestBodyweight([], '2026-09-03')).toBeNull();
    });

    it('identifica los tres grandes por nombre, sin acentos, y descarta variantes', () => {
        expect(identifyBigLift('SENTADILLA')).toBe('squat');
        expect(identifyBigLift({ name: 'sentadilla trasera' })).toBe('squat');
        expect(identifyBigLift('Sentadilla búlgara')).toBeNull();
        expect(identifyBigLift('PRESS DE BANCA')).toBe('bench');
        expect(identifyBigLift('press banca')).toBe('bench');
        expect(identifyBigLift('Press banca inclinado')).toBeNull();
        expect(identifyBigLift('Peso muerto sumo')).toBe('deadlift');
        expect(identifyBigLift('Peso muerto rumano')).toBeNull();
        expect(identifyBigLift('Prensa de piernas')).toBeNull();
    });

    it('construye la serie con 1RM / peso corporal y DOTS por sesión', () => {
        const workouts = [
            { createdAt: at('2026-09-01'), exercises: [{ name: 'Sentadilla', sets: [{ weight: 100, reps: 1 }, { weight: 120, reps: 1, setType: 'W' }] }] },
            { createdAt: at('2026-09-10'), exercises: [{ name: 'Press de banca', sets: [{ weight: 80, reps: 1 }] }, { name: 'Curl', sets: [{ weight: 20, reps: 10 }] }] }
        ];
        const series = buildRelativeStrengthSeries(workouts, [{ date: '2026-09-02', weight: 80 }, { date: '2026-09-11', weight: 79 }]);
        expect(series.hasWeights).toBe(true);
        expect(series.lifts).toEqual(['squat', 'bench']);
        expect(series.points).toHaveLength(2);
        expect(series.points[0]).toMatchObject({ dateId: '2026-09-01', label: '01/09', squat: 1.25, squat1RM: 100, bodyweight: 80 });
        expect(series.points[0].squatDots).toBe(calculateDots(100, 80));
        expect(series.points[1]).toMatchObject({ bench: 1.01, bodyweight: 79 });
    });

    it('sin pesajes avisa con hasWeights = false', () => {
        const series = buildRelativeStrengthSeries([{ createdAt: at('2026-09-01'), exercises: [{ name: 'Sentadilla', sets: [{ weight: 100, reps: 5 }] }] }], []);
        expect(series).toMatchObject({ hasWeights: false, hasLifts: true, points: [] });
    });
});
