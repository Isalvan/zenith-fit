import { useEffect } from 'react';
import { db } from '../firebase';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { getTimeZone, isPushSupported, subscribeToPush } from '../utils/pushSubscription';
import { isApiMode } from '../data/source';
import { getSettings, mergeSettings } from '../data/repos/settings';

export const useNotifications = (user) => {
    const uid = user?.uid;
    useEffect(() => {
        if (!uid || !isPushSupported() || Notification.permission !== 'granted') return;
        let cancelled = false;
        const syncApi = async () => {
            const settings = await getSettings(uid);
            if (cancelled || !settings || (!settings.notificationEnabled && !settings.restPushEnabled)) return;
            await subscribeToPush(uid);
            const timeZone = getTimeZone();
            if (!cancelled && settings.timeZone !== timeZone) await mergeSettings(uid, { timeZone });
        };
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
        (isApiMode() ? syncApi() : sync()).catch(() => console.warn('No se pudo sincronizar la suscripción push.'));
        return () => { cancelled = true; };
    }, [uid]);
};
