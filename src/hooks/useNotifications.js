import { useEffect } from 'react';
import { db } from '../firebase';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { getTimeZone, isPushSupported, subscribeToPush } from '../utils/pushSubscription';
import { isApiMode } from '../data/source';

export const useNotifications = (user) => {
    const uid = user?.uid;
    useEffect(() => {
        // Las suscripciones push viven en Firebase (y el Worker exige su token): no aplican con la API.
        if (!uid || isApiMode() || !isPushSupported() || Notification.permission !== 'granted') return;
        let cancelled = false;
        const sync = async () => {
            const ref = doc(db, 'user_settings', uid);
            const snap = await getDoc(ref);
            if (cancelled || !snap.exists() || (!snap.data().notificationEnabled && !snap.data().restPushEnabled)) return;
            await subscribeToPush(uid);
            const timeZone = getTimeZone();
            if (!cancelled && snap.data().timeZone !== timeZone) {
                await setDoc(ref, { timeZone }, { merge: true });
            }
        };
        sync().catch(() => console.warn('No se pudo sincronizar la suscripción push.'));
        return () => { cancelled = true; };
    }, [uid]);
};
