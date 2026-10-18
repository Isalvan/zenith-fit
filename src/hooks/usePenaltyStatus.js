import { useEffect, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { collection, doc, limit, onSnapshot, orderBy, query } from 'firebase/firestore';
import { auth, db } from '../firebase';
import { COLLECTIONS } from '../db/models';

const empty = { status: null, days: [], weeklyPlan: null, loading: false };
const convertDates = (value) => {
    if (value?.toDate) return value.toDate();
    if (Array.isArray(value)) return value.map(convertDates);
    if (value && typeof value === 'object' && !(value instanceof Date)) {
        return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, convertDates(item)]));
    }
    return value;
};

export function usePenaltyStatus() {
    const [data, setData] = useState({ ...empty, loading: true });
    useEffect(() => {
        let subscriptions = [];
        let generation = 0;
        const stopAuth = onAuthStateChanged(auth, (user) => {
            subscriptions.forEach((stop) => stop());
            subscriptions = [];
            const currentGeneration = ++generation;
            if (!user) {
                setData(empty);
                return;
            }
            setData({ ...empty, loading: true });
            const settled = new Set();
            const receive = (key, value) => {
                if (generation !== currentGeneration) return;
                settled.add(key);
                setData((previous) => ({ ...previous, [key]: value, loading: settled.size < 3 }));
            };
            const statusRef = doc(db, COLLECTIONS.PENALTY_STATUS, user.uid);
            const sources = [
                ['status', statusRef, null],
                ['days', query(collection(statusRef, 'days'), orderBy('date', 'desc'), limit(180)), []],
                ['weeklyPlan', doc(db, COLLECTIONS.WEEKLY_PLANS, user.uid), null]
            ];
            subscriptions = sources.map(([key, ref, fallback]) => onSnapshot(ref, (snapshot) => {
                const value = key === 'days' ? snapshot.docs.map((d) => convertDates({ ...d.data(), date: d.data().date || d.id }))
                    : snapshot.exists() ? convertDates(snapshot.data()) : null;
                receive(key, value);
            }, () => receive(key, fallback)));
        });
        return () => {
            generation++;
            stopAuth();
            subscriptions.forEach((stop) => stop());
        };
    }, []);
    return data;
}
