import { useEffect, useState } from 'react';
import { authSession } from '../data/session';
import { subscribeHealthDays } from '../data/repos/health';

/** Últimos `days` resúmenes diarios de salud, del más antiguo al más reciente (Firestore o API). */
export function useHealthDaily(days = 90) {
    const uid = authSession.currentUser?.uid;
    const [entries, setEntries] = useState([]);
    const [loading, setLoading] = useState(() => !!uid);

    useEffect(() => {
        if (!uid) return undefined;
        return subscribeHealthDays(uid, days, (list) => {
            setEntries(list);
            setLoading(false);
        }, (error) => {
            console.error('useHealthDaily:', error);
            setLoading(false);
        });
    }, [uid, days]);

    return { entries, loading };
}
