import { useEffect } from 'react';
import { db, auth } from '../firebase';
import { doc, onSnapshot } from 'firebase/firestore';

export const useNotifications = () => {
    useEffect(() => {
        if (!auth.currentUser) return;

        let notificationShownToday = false;
        
        const checkNotification = (settings) => {
            if (!settings.notificationEnabled || !settings.notificationTime) return;

            const now = new Date();
            const [hours, minutes] = settings.notificationTime.split(':').map(Number);
            
            const targetTime = new Date();
            targetTime.setHours(hours, minutes, 0, 0);

            // Si ya pasó la hora hoy y no se ha mostrado, marcamos para mañana
            // o simplemente comprobamos si estamos en el minuto exacto
            const diff = now - targetTime;
            
            // Si estamos dentro del mismo minuto del target time
            if (diff >= 0 && diff < 60000 && !notificationShownToday) {
                if (Notification.permission === 'granted') {
                    new Notification('🚀 ZENITH FIT: HORA DE ENTRENAR', {
                        body: 'Tu sesión programada empieza ahora. ¡No te detengas!',
                        icon: '/zenithfit-logo.png',
                        badge: '/zenithfit-logo.png',
                        vibrate: [200, 100, 200]
                    });
                    notificationShownToday = true;
                    
                    // Resetear el flag después de 1 minuto para evitar duplicados
                    setTimeout(() => {
                        notificationShownToday = false;
                    }, 61000);
                }
            } else if (diff < 0) {
                notificationShownToday = false;
            }
        };

        const settingsRef = doc(db, 'user_settings', auth.currentUser.uid);
        const unsub = onSnapshot(settingsRef, (snap) => {
            if (snap.exists()) {
                const settings = snap.data();
                
                // Chequeo inicial y luego cada minuto
                checkNotification(settings);
                const interval = setInterval(() => checkNotification(settings), 30000);
                return () => clearInterval(interval);
            }
        });

        return () => unsub();
    }, []);
};
