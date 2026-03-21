import { useEffect } from 'react';
import { db, auth } from '../firebase';
import { doc, onSnapshot } from 'firebase/firestore';

export const useNotifications = () => {
    useEffect(() => {
        if (!auth.currentUser) return;

        let lastCheckMinute = -1;
        
        const checkNotification = (settings) => {
            if (!settings.notificationEnabled || !settings.notificationTime) return;

            const now = new Date();
            const currentDay = now.getDay(); // 0=Sun, 1=Mon...
            const currentMinute = now.getHours() * 60 + now.getMinutes();

            // Evitar múltiples disparos en el mismo minuto
            if (currentMinute === lastCheckMinute) return;

            const [hours, minutes] = settings.notificationTime.split(':').map(Number);
            const targetMinute = hours * 60 + minutes;

            // Verificar si el día actual está en los días seleccionados
            const daysToNotify = settings.notificationDays || [1,2,3,4,5,6,0];
            const isWorkoutDay = daysToNotify.includes(currentDay);

            if (isWorkoutDay && currentMinute === targetMinute) {
                if (Notification.permission === 'granted') {
                    new Notification('🚀 ZENITH FIT: HORA DE ENTRENAR', {
                        body: 'Tu sesión programada empieza ahora. ¡No te detengas!',
                        icon: '/zenithfit-logo.png',
                        badge: '/zenithfit-logo.png',
                        vibrate: [200, 100, 200],
                        requireInteraction: true
                    });
                    lastCheckMinute = currentMinute;
                }
            }
        };

        const settingsRef = doc(db, 'user_settings', auth.currentUser.uid);
        const unsub = onSnapshot(settingsRef, (snap) => {
            if (snap.exists()) {
                const settings = snap.data();
                
                // Chequeo inicial
                checkNotification(settings);

                // Intervalo de chequeo cada 30 segundos
                const interval = setInterval(() => checkNotification(settings), 30000);
                return () => clearInterval(interval);
            }
        });

        return () => unsub();
    }, []);
};
