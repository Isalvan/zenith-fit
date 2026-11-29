import { describe, it, expect } from 'vitest';
import { calculateCanonicalStreak } from '../streakCalculator';

describe('calculateCanonicalStreak', () => {
    // Definimos semanas de prueba basadas en fechas locales
    // Lunes 2026-08-17 a Domingo 2026-08-23 (semana anterior -2)
    // Lunes 2026-08-24 a Domingo 2026-08-30 (semana anterior -1)
    // Lunes 2026-08-31 a Domingo 2026-09-06 (semana en curso)
    // Jueves 2026-09-03 (hoy)

    const baseRefDate = new Date(2026, 8, 3, 14, 0, 0); // 3 de Septiembre de 2026 (Jueves)

    it('1. Una fecha protegida entre dos entrenamientos mantiene la racha', () => {
        // En la semana actual:
        // Lunes 2026-08-31: entreno
        // Martes 2026-09-01: protegido
        // Miércoles 2026-09-02: protegido
        // Jueves 2026-09-03 (hoy): entreno
        // weeklyTarget = 4. Con 2 días protegidos, target efectivo = 4 - 2 = 2.
        // Hizo 2 entrenamientos -> semana cumplida -> racha = 2.
        const workouts = [
            { createdAt: new Date(2026, 7, 31, 10, 0), sessionType: 'strength' }, // 2026-08-31 Lunes
            { createdAt: new Date(2026, 8, 3, 10, 0), sessionType: 'strength' }   // 2026-09-03 Jueves
        ];
        const protections = [
            { date: '2026-09-01', reason: 'sick' },     // Martes
            { date: '2026-09-02', reason: 'vacation' } // Miércoles
        ];

        const streak = calculateCanonicalStreak({
            workouts,
            protections,
            weeklyTarget: 4,
            referenceDate: baseRefDate
        });

        expect(streak).toBe(2);
    });

    it('2. Varios días protegidos consecutivos mantienen la racha sin sumarla', () => {
        // Semana pasada: 4 entrenamientos completados (L, M, X, J)
        // Semana actual: Martes, Miércoles, Jueves protegidos. 0 entrenamientos hasta hoy.
        // target efectivo semana actual = 4 - 3 = 1.
        // Días restantes = 3 (V, S, D). needed = 1 <= 3 -> semana sigue viva.
        // Suma 0 de la semana actual y 4 de la semana pasada -> racha = 4.
        const workouts = [
            { createdAt: new Date(2026, 7, 24, 10, 0), sessionType: 'strength' },
            { createdAt: new Date(2026, 7, 25, 10, 0), sessionType: 'strength' },
            { createdAt: new Date(2026, 7, 26, 10, 0), sessionType: 'strength' },
            { createdAt: new Date(2026, 7, 27, 10, 0), sessionType: 'strength' },
        ];
        const protections = [
            { date: '2026-09-01', reason: 'sick' },
            { date: '2026-09-02', reason: 'sick' },
            { date: '2026-09-03', reason: 'sick' }
        ];

        const streak = calculateCanonicalStreak({
            workouts,
            protections,
            weeklyTarget: 4,
            referenceDate: baseRefDate
        });

        expect(streak).toBe(4);
    });

    it('3. Una fecha sin entrenamiento ni protección rompe la racha si no se cumple el objetivo', () => {
        // Semana pasada: solo 2 entrenamientos y 0 protecciones con weeklyTarget = 4.
        // Semana actual: 2 entrenamientos.
        // La semana pasada falló -> racha pasada se rompe, solo cuenta semana actual (2).
        const workouts = [
            { createdAt: new Date(2026, 7, 24, 10, 0), sessionType: 'strength' },
            { createdAt: new Date(2026, 7, 25, 10, 0), sessionType: 'strength' },
            // Faltaron 2 entrenamientos en la semana pasada
            { createdAt: new Date(2026, 7, 31, 10, 0), sessionType: 'strength' },
            { createdAt: new Date(2026, 8, 3, 10, 0), sessionType: 'strength' }
        ];

        const streak = calculateCanonicalStreak({
            workouts,
            protections: [],
            weeklyTarget: 4,
            referenceDate: baseRefDate
        });

        // Solo suma los 2 de la semana actual viva, no los 2 de la semana pasada rota
        expect(streak).toBe(2);
    });

    it('4. Un entrenamiento en una fecha protegida tiene prioridad y suma', () => {
        // Hoy 2026-09-03 tiene protección Y además tiene entrenamiento.
        // El entrenamiento tiene prioridad total: suma a la racha y no resta de protecciones.
        const workouts = [
            { createdAt: new Date(2026, 8, 3, 10, 0), sessionType: 'strength' }
        ];
        const protections = [
            { date: '2026-09-03', reason: 'personal' }
        ];

        const streak = calculateCanonicalStreak({
            workouts,
            protections,
            weeklyTarget: 4,
            referenceDate: baseRefDate
        });

        // needed = 4 - 1 = 3 <= 4 (restan V, S, D = 3 + 1)
        expect(streak).toBe(1);
    });

    it('5. Añadir retroactivamente una protección recalcula la racha', () => {
        // Semana pasada el usuario entrenó 3 de 4 días.
        // Sin protección: racha rota.
        const workouts = [
            { createdAt: new Date(2026, 7, 24, 10, 0), sessionType: 'strength' },
            { createdAt: new Date(2026, 7, 25, 10, 0), sessionType: 'strength' },
            { createdAt: new Date(2026, 7, 26, 10, 0), sessionType: 'strength' },
            // Semana actual: 1 entreno
            { createdAt: new Date(2026, 7, 31, 10, 0), sessionType: 'strength' }
        ];

        const streakWithoutProtection = calculateCanonicalStreak({
            workouts,
            protections: [],
            weeklyTarget: 4,
            referenceDate: baseRefDate
        });
        expect(streakWithoutProtection).toBe(1); // Semana pasada rota

        // Con protección retroactiva el 2026-08-28 (Viernes pasado):
        // Target efectivo semana pasada: 4 - 1 = 3. Hizo 3 -> Cumplida!
        const streakWithRetroactiveProtection = calculateCanonicalStreak({
            workouts,
            protections: [{ date: '2026-08-28', reason: 'sick' }],
            weeklyTarget: 4,
            referenceDate: baseRefDate
        });

        expect(streakWithRetroactiveProtection).toBe(4); // 3 de la pasada + 1 de la actual
    });

    it('6. Eliminar una protección puede provocar que la racha se rompa al recalcularse', () => {
        const workouts = [
            { createdAt: new Date(2026, 7, 24, 10, 0), sessionType: 'strength' },
            { createdAt: new Date(2026, 7, 25, 10, 0), sessionType: 'strength' },
            { createdAt: new Date(2026, 7, 26, 10, 0), sessionType: 'strength' },
            { createdAt: new Date(2026, 7, 31, 10, 0), sessionType: 'strength' }
        ];

        // Con protección: 4
        expect(calculateCanonicalStreak({
            workouts,
            protections: [{ date: '2026-08-28', reason: 'sick' }],
            weeklyTarget: 4,
            referenceDate: baseRefDate
        })).toBe(4);

        // Sin la protección eliminada: cae a 1
        expect(calculateCanonicalStreak({
            workouts,
            protections: [],
            weeklyTarget: 4,
            referenceDate: baseRefDate
        })).toBe(1);
    });

    it('7. Editar motivo o notas no cambia el resultado numérico', () => {
        const workouts = [
            { createdAt: new Date(2026, 8, 3, 10, 0), sessionType: 'strength' }
        ];
        const protA = [{ date: '2026-09-01', reason: 'sick', notes: 'Gripe fuerte' }];
        const protB = [{ date: '2026-09-01', reason: 'vacation', notes: 'Viaje familiar' }];

        const streakA = calculateCanonicalStreak({ workouts, protections: protA, weeklyTarget: 4, referenceDate: baseRefDate });
        const streakB = calculateCanonicalStreak({ workouts, protections: protB, weeklyTarget: 4, referenceDate: baseRefDate });

        expect(streakA).toBe(streakB);
    });

    it('8. Las protecciones futuras no afectan todavía a la racha', () => {
        // Hoy es 2026-09-03. Protecciones para 2026-09-10 (futuro)
        const workouts = [
            { createdAt: new Date(2026, 8, 3, 10, 0), sessionType: 'strength' }
        ];
        const futureProtections = [
            { date: '2026-09-10', reason: 'vacation' },
            { date: '2026-09-11', reason: 'vacation' }
        ];

        const streakWithoutFuture = calculateCanonicalStreak({
            workouts,
            protections: [],
            weeklyTarget: 4,
            referenceDate: baseRefDate
        });

        const streakWithFuture = calculateCanonicalStreak({
            workouts,
            protections: futureProtections,
            weeklyTarget: 4,
            referenceDate: baseRefDate
        });

        expect(streakWithFuture).toBe(streakWithoutFuture);
    });

    it('9. Unicidad y orden: múltiples entradas en la misma fecha no duplican conteo', () => {
        const workouts = [
            { createdAt: new Date(2026, 8, 3, 10, 0), sessionType: 'strength' },
            { createdAt: new Date(2026, 8, 3, 18, 0), sessionType: 'strength' } // 2 sesiones mismo día
        ];
        const protections = [
            { date: '2026-09-01', reason: 'sick' },
            { date: '2026-09-01', reason: 'sick' } // duplicado defensivo
        ];

        const streak = calculateCanonicalStreak({
            workouts,
            protections,
            weeklyTarget: 4,
            referenceDate: baseRefDate
        });

        expect(streak).toBe(1);
    });

    it('10. Las fechas se comportan correctamente alrededor de medianoche sin UTC shift', () => {
        // Sesión a las 23:59 del 2026-08-31 y sesión a las 00:01 del 2026-09-01
        const workouts = [
            // Horas de Madrid explícitas (CEST): no dependen de la zona horaria de la máquina
            { createdAt: new Date('2026-08-31T23:59:00+02:00'), sessionType: 'strength' },
            { createdAt: new Date('2026-09-01T00:01:00+02:00'), sessionType: 'strength' }
        ];

        const streak = calculateCanonicalStreak({
            workouts,
            protections: [],
            weeklyTarget: 4,
            referenceDate: baseRefDate
        });

        // 2 días distintos de entrenamiento en la semana en curso
        expect(streak).toBe(2);
    });

    it('11. Un usuario sin protecciones obtiene exactamente el mismo resultado previo', () => {
        // 4 sesiones semana -1, 4 sesiones semana -2, 2 sesiones semana actual viva
        const workouts = [
            { createdAt: new Date(2026, 7, 17, 10, 0), sessionType: 'strength' },
            { createdAt: new Date(2026, 7, 18, 10, 0), sessionType: 'strength' },
            { createdAt: new Date(2026, 7, 19, 10, 0), sessionType: 'strength' },
            { createdAt: new Date(2026, 7, 20, 10, 0), sessionType: 'strength' },
            { createdAt: new Date(2026, 7, 24, 10, 0), sessionType: 'strength' },
            { createdAt: new Date(2026, 7, 25, 10, 0), sessionType: 'strength' },
            { createdAt: new Date(2026, 7, 26, 10, 0), sessionType: 'strength' },
            { createdAt: new Date(2026, 7, 27, 10, 0), sessionType: 'strength' },
            { createdAt: new Date(2026, 7, 31, 10, 0), sessionType: 'strength' },
            { createdAt: new Date(2026, 8, 3, 10, 0), sessionType: 'strength' }
        ];

        const streak = calculateCanonicalStreak({
            workouts,
            protections: [],
            weeklyTarget: 4,
            referenceDate: baseRefDate
        });

        expect(streak).toBe(10); // 4 + 4 + 2 = 10
    });

    it('12. Semana completamente protegida actúa como puente neutro sin romper la racha', () => {
        // Semana -2 (2026-08-17): 4 sesiones (4)
        // Semana -1 (2026-08-24): 7 días protegidos (vacaciones/gripe), 0 sesiones
        // Semana actual (2026-08-31): 2 sesiones (Lunes 31 y Jueves 3)
        const workouts = [
            { createdAt: new Date(2026, 7, 17, 10, 0), sessionType: 'strength' },
            { createdAt: new Date(2026, 7, 18, 10, 0), sessionType: 'strength' },
            { createdAt: new Date(2026, 7, 19, 10, 0), sessionType: 'strength' },
            { createdAt: new Date(2026, 7, 20, 10, 0), sessionType: 'strength' },
            { createdAt: new Date(2026, 7, 31, 10, 0), sessionType: 'strength' },
            { createdAt: new Date(2026, 8, 3, 10, 0), sessionType: 'strength' }
        ];

        const protections = [
            { date: '2026-08-24', reason: 'sick' },
            { date: '2026-08-25', reason: 'sick' },
            { date: '2026-08-26', reason: 'sick' },
            { date: '2026-08-27', reason: 'sick' },
            { date: '2026-08-28', reason: 'sick' },
            { date: '2026-08-29', reason: 'sick' },
            { date: '2026-08-30', reason: 'sick' }
        ];

        const streak = calculateCanonicalStreak({
            workouts,
            protections,
            weeklyTarget: 4,
            referenceDate: baseRefDate
        });

        // Semana actual (2) + Semana puente (0) + Semana -2 (4) = 6
        expect(streak).toBe(6);
    });
});
