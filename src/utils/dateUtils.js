/**
 * Centralized local calendar date utilities for ZenithFit.
 * Avoids UTC shifting by working with local year, month, and day.
 */

export const toDateId = (date) => {
    const d = date instanceof Date ? date : new Date(date);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
};

export const parseDateId = (id) => {
    if (!id || typeof id !== 'string') return new Date();
    const [y, m, d] = id.split('-').map(Number);
    return new Date(y, m - 1, d);
};

export const daysBetween = (a, b) => {
    const ms = 1000 * 60 * 60 * 24;
    const da = new Date(a.getFullYear(), a.getMonth(), a.getDate());
    const dbb = new Date(b.getFullYear(), b.getMonth(), b.getDate());
    return Math.round((dbb - da) / ms);
};
