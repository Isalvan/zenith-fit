import { useEffect, useState } from 'react';
import { collection, limit, onSnapshot, orderBy, query } from 'firebase/firestore';
import { db, auth } from '../firebase';

/** Últimos `days` resúmenes diarios de salud (health_daily/{uid}/days), del más antiguo al más reciente. */
export function useHealthDaily(days = 90) {
    const [entries, setEntries] = useState([]);
    const [loading, setLoading] = useState(() => !!auth.currentUser);

    useEffect(() => {
        const uid = auth.currentUser?.uid;
        if (!uid) return undefined;
        const q = query(collection(db, 'health_daily', uid, 'days'), orderBy('date', 'desc'), limit(days));
        return onSnapshot(q, (snap) => {
            setEntries(snap.docs.map((d) => ({ id: d.id, ...d.data() })).reverse());
            setLoading(false);
        }, (error) => {
            console.error('useHealthDaily:', error);
            setLoading(false);
        });
    }, [days]);

    return { entries, loading };
}
