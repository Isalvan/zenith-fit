/**
 * Centralized local calendar date utilities for ZenithFit.
 * Avoids UTC shifting by working with local year, month, and day.
 */

export const DATE_ID_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export const isValidDateId = (value) => {
    if (typeof value !== 'string' || !DATE_ID_PATTERN.test(value)) return false;
    const [year, month, day] = value.split('-').map(Number);
    const parsed = new Date(year, month - 1, day);
    return parsed.getFullYear() === year
        && parsed.getMonth() === month - 1
        && parsed.getDate() === day;
};

export const toDateId = (date) => {
    if (typeof date === 'string' && DATE_ID_PATTERN.test(date)) {
        if (!isValidDateId(date)) throw new RangeError('INVALID_DATE');
        return date;
    }

    const normalized = typeof date?.toDate === 'function' ? date.toDate() : date;
    const d = normalized instanceof Date ? normalized : new Date(normalized);
    if (Number.isNaN(d.getTime())) throw new RangeError('INVALID_DATE');
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
};

export const parseDateId = (id) => {
    if (!isValidDateId(id)) return new Date(Number.NaN);
    const [y, m, d] = id.split('-').map(Number);
    return new Date(y, m - 1, d);
};

export const daysBetween = (a, b) => {
    const ms = 1000 * 60 * 60 * 24;
    const da = new Date(a.getFullYear(), a.getMonth(), a.getDate());
    const dbb = new Date(b.getFullYear(), b.getMonth(), b.getDate());
    return Math.round((dbb - da) / ms);
};
