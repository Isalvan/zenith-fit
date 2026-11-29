import { describe, expect, it } from 'vitest';
import { isValidDateId, parseDateId, toDateId } from '../dateUtils';

describe('dateUtils', () => {
    it('preserves valid local YYYY-MM-DD strings without UTC parsing', () => {
        expect(toDateId('2026-09-03')).toBe('2026-09-03');
    });

    it('supports Firestore Timestamp-like values through toDate()', () => {
        const timestamp = {
            toDate: () => new Date('2026-09-03T21:59:00Z')
        };
        expect(toDateId(timestamp)).toBe('2026-09-03');
    });

    it('rejects malformed and impossible calendar dates', () => {
        expect(isValidDateId('2026-02-29')).toBe(false);
        expect(isValidDateId('2026-13-01')).toBe(false);
        expect(() => toDateId('2026-02-29')).toThrow('INVALID_DATE');
        expect(() => toDateId('not-a-date')).toThrow('INVALID_DATE');
        expect(Number.isNaN(parseDateId('2026-13-01').getTime())).toBe(true);
    });
});
