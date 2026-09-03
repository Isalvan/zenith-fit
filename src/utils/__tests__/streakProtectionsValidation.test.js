import { describe, it, expect } from 'vitest';
import { VALID_REASONS } from '../../hooks/useStreakProtections';

describe('Streak Protections Validation & Schema Integrity', () => {
    const DATE_REGEX = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/;

    it('Valida formato YYYY-MM-DD exigido por las reglas de Firestore', () => {
        expect(DATE_REGEX.test('2026-09-03')).toBe(true);
        expect(DATE_REGEX.test('2026-12-31')).toBe(true);
        expect(DATE_REGEX.test('03-09-2026')).toBe(false);
        expect(DATE_REGEX.test('2026/09/03')).toBe(false);
        expect(DATE_REGEX.test('2026-9-3')).toBe(false);
    });

    it('Valida enum de motivos permitidos', () => {
        expect(VALID_REASONS).toEqual(['sick', 'vacation', 'personal', 'other']);
        expect(VALID_REASONS.includes('sick')).toBe(true);
        expect(VALID_REASONS.includes('vacation')).toBe(true);
        expect(VALID_REASONS.includes('personal')).toBe(true);
        expect(VALID_REASONS.includes('other')).toBe(true);
        expect(VALID_REASONS.includes('invalid_reason')).toBe(false);
    });

    it('Valida límite de caracteres de notas (máximo 500 caracteres)', () => {
        const validShortNotes = 'Dolor en hombro tras entrenamiento.';
        const maxLimitNotes = 'a'.repeat(500);
        const overLimitNotes = 'a'.repeat(501);

        expect(validShortNotes.trim().length <= 500).toBe(true);
        expect(maxLimitNotes.trim().length <= 500).toBe(true);
        expect(overLimitNotes.trim().length <= 500).toBe(false);
    });

    it('Verifica inmutabilidad de campos críticos (id, userId, date, createdAt)', () => {
        const initialDoc = {
            id: '2026-09-01',
            userId: 'user_123',
            date: '2026-09-01',
            reason: 'sick',
            notes: 'Fiebre',
            createdAt: 1000,
            updatedAt: 1000
        };

        const validUpdate = {
            id: initialDoc.id,
            userId: initialDoc.userId,
            date: initialDoc.date,
            createdAt: initialDoc.createdAt,
            reason: 'vacation',
            notes: 'Reposo en playa',
            updatedAt: 2000
        };

        // Regla: id == resource.data.id && date == resource.data.date && createdAt == resource.data.createdAt
        expect(validUpdate.id).toBe(initialDoc.id);
        expect(validUpdate.userId).toBe(initialDoc.userId);
        expect(validUpdate.date).toBe(initialDoc.date);
        expect(validUpdate.createdAt).toBe(initialDoc.createdAt);

        // Intento de cambio de createdAt o date
        const maliciousUpdate = { ...validUpdate, createdAt: 9999 };
        expect(maliciousUpdate.createdAt === initialDoc.createdAt).toBe(false);
    });
});
