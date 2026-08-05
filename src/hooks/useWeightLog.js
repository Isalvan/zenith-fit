import { useState, useEffect, useMemo, useCallback } from 'react';
import {
    collection,
    doc,
    onSnapshot,
    orderBy,
    query,
    setDoc,
    deleteDoc,
    serverTimestamp,
} from 'firebase/firestore';
import { db, auth } from '../firebase';
import { COLLECTIONS } from '../db/models';

export const toDateId = (date) => {
    const d = date instanceof Date ? date : new Date(date);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
};

const parseDateId = (id) => {
    const [y, m, d] = id.split('-').map(Number);
    return new Date(y, m - 1, d);
};

const daysBetween = (a, b) => {
    const ms = 1000 * 60 * 60 * 24;
    const da = new Date(a.getFullYear(), a.getMonth(), a.getDate());
    const dbb = new Date(b.getFullYear(), b.getMonth(), b.getDate());
    return Math.round((dbb - da) / ms);
};

export const useWeightLog = () => {
    const [entries, setEntries] = useState([]);
    const [loading, setLoading] = useState(() => !!auth.currentUser);

    useEffect(() => {
        if (!auth.currentUser) return;
        const ref = collection(
            db,
            COLLECTIONS.WEIGHT_LOGS,
            auth.currentUser.uid,
            'entries'
        );
        const q = query(ref, orderBy('date', 'asc'));
        const unsub = onSnapshot(
            q,
            (snap) => {
                const list = snap.docs.map((d) => {
                    const data = d.data();
                    return {
                        id: d.id,
                        ...data,
                        dateObj: parseDateId(data.date || d.id),
                    };
                });
                setEntries(list);
                setLoading(false);
            },
            (err) => {
                console.error('useWeightLog error:', err);
                setLoading(false);
            }
        );
        return () => unsub();
    }, []);

    const upsertEntry = useCallback(async ({ date, weight, note = '', time = '' }) => {
        if (!auth.currentUser) return;
        const id = toDateId(date);
        const ref = doc(
            db,
            COLLECTIONS.WEIGHT_LOGS,
            auth.currentUser.uid,
            'entries',
            id
        );
        await setDoc(
            ref,
            {
                date: id,
                weight: Number(Number(weight).toFixed(1)),
                note: note?.trim() || '',
                time: time?.trim() || '',
                updatedAt: serverTimestamp(),
                createdAt: serverTimestamp(),
            },
            { merge: true }
        );
    }, []);

    const deleteEntry = useCallback(async (entryId) => {
        if (!auth.currentUser) return;
        const ref = doc(
            db,
            COLLECTIONS.WEIGHT_LOGS,
            auth.currentUser.uid,
            'entries',
            entryId
        );
        await deleteDoc(ref);
    }, []);

    const derived = useMemo(() => {
        if (!entries.length) {
            return {
                latest: null,
                previous: null,
                deltaSinceLast: null,
                daysSinceLast: null,
                firstOfMonth: null,
                deltaSinceFirstOfMonth: null,
                trend7d: null,
                min: null,
                max: null,
                totalEntries: 0,
            };
        }
        
        // Filtrar datos corruptos y garantizar ordenación por fecha real
        const validEntries = entries.filter((e) => e.dateObj instanceof Date && !isNaN(e.dateObj.valueOf()));
        
        if (!validEntries.length) {
            return {
                latest: null,
                previous: null,
                deltaSinceLast: null,
                daysSinceLast: null,
                firstOfMonth: null,
                deltaSinceFirstOfMonth: null,
                trend7d: null,
                min: null,
                max: null,
                totalEntries: entries.length, // Devolver la cantidad real aunque haya corruptos
            };
        }

        const sortedEntries = [...validEntries].sort((a, b) => a.dateObj.getTime() - b.dateObj.getTime());
        const latest = sortedEntries[sortedEntries.length - 1];
        const previous = sortedEntries.length > 1 ? sortedEntries[sortedEntries.length - 2] : null;

        const today = new Date();
        const daysSinceLast = daysBetween(latest.dateObj, today);

        const firstOfMonthDate = new Date(today.getFullYear(), today.getMonth(), 1);
        const firstOfMonth =
            sortedEntries.find((e) => e.dateObj >= firstOfMonthDate) || null;

        const deltaSinceLast = previous
            ? Number((latest.weight - previous.weight).toFixed(1))
            : null;
        const deltaSinceFirstOfMonth =
            firstOfMonth && firstOfMonth.id !== latest.id
                ? Number((latest.weight - firstOfMonth.weight).toFixed(1))
                : null;

        // Tendencia de los últimos 7 días (media móvil de pesajes en los últimos 7 días)
        const lastDate = new Date(latest.dateObj.getFullYear(), latest.dateObj.getMonth(), latest.dateObj.getDate());
        const cutoff7d = new Date(lastDate);
        cutoff7d.setDate(cutoff7d.getDate() - 6);

        const entries7d = sortedEntries.filter((e) => {
            const ed = new Date(e.dateObj.getFullYear(), e.dateObj.getMonth(), e.dateObj.getDate());
            return ed.getTime() >= cutoff7d.getTime() && ed.getTime() <= lastDate.getTime();
        });

        const trend7d = entries7d.length > 0
            ? Number((entries7d.reduce((acc, curr) => acc + Number(curr.weight), 0) / entries7d.length).toFixed(1))
            : null;

        const weights = entries.map((e) => e.weight);
        const min = Math.min(...weights);
        const max = Math.max(...weights);

        return {
            latest,
            previous,
            deltaSinceLast,
            daysSinceLast,
            firstOfMonth,
            deltaSinceFirstOfMonth,
            trend7d,
            min,
            max,
            totalEntries: entries.length,
        };
    }, [entries]);

    return {
        entries,
        loading,
        upsertEntry,
        deleteEntry,
        ...derived,
    };
};

/**
 * Time-window moving average: for each entry, average of all entries
 * within `windowDays` previous days (inclusive). Returns same length as entries
 * with { ...entry, trend: number | null }.
 */
export const computeTrend = (entries, windowDays = 14) => {
    return entries.map((entry, idx) => {
        const start = new Date(entry.dateObj);
        start.setDate(start.getDate() - windowDays);
        let sum = 0;
        let count = 0;
        for (let i = idx; i >= 0; i--) {
            if (entries[i].dateObj < start) break;
            sum += entries[i].weight;
            count++;
        }
        return { ...entry, trend: count > 0 ? Number((sum / count).toFixed(2)) : null };
    });
};

/**
 * Aggregate entries into period buckets (week or month). Returns
 * [{ key: 'YYYY-Www' | 'YYYY-MM', dateObj, weight (avg), count }].
 */
export const aggregateByPeriod = (entries, period = 'week') => {
    if (!entries.length) return [];
    const buckets = new Map();

    const weekKey = (d) => {
        const tmp = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
        const dayNum = tmp.getUTCDay() || 7;
        tmp.setUTCDate(tmp.getUTCDate() + 4 - dayNum);
        const yearStart = new Date(Date.UTC(tmp.getUTCFullYear(), 0, 1));
        const weekNo = Math.ceil(((tmp - yearStart) / 86400000 + 1) / 7);
        return `${tmp.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
    };
    const monthKey = (d) =>
        `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;

    entries.forEach((e) => {
        const key = period === 'month' ? monthKey(e.dateObj) : weekKey(e.dateObj);
        if (!buckets.has(key)) {
            buckets.set(key, { key, sum: 0, count: 0, dateObj: e.dateObj });
        }
        const b = buckets.get(key);
        b.sum += e.weight;
        b.count += 1;
        if (e.dateObj > b.dateObj) b.dateObj = e.dateObj;
    });

    return Array.from(buckets.values())
        .map((b) => ({
            key: b.key,
            dateObj: b.dateObj,
            weight: Number((b.sum / b.count).toFixed(1)),
            count: b.count,
        }))
        .sort((a, b) => a.dateObj - b.dateObj);
};

export const filterByRange = (entries, range) => {
    if (range === 'all' || !entries.length) return entries;
    const now = new Date();
    const cutoff = new Date(now);
    const map = { '7d': 7, '1m': 30, '3m': 90, '1y': 365 };
    cutoff.setDate(cutoff.getDate() - (map[range] ?? 30));
    return entries.filter((e) => e.dateObj >= cutoff);
};
