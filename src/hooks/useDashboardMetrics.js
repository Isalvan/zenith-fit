import { useState, useEffect } from 'react';
import { db, auth } from '../firebase';
import { collection, query, where, onSnapshot, orderBy, doc, limit } from 'firebase/firestore';

export const useDashboardMetrics = () => {
    const [metrics, setMetrics] = useState({ 
        effectiveSetsWeek: 0, 
        sessionsWeek: 0,
        consistencyScore: 0,
        targetSessions: 4,
        currentStreak: 0
    });
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        if (!auth.currentUser) return;
        setLoading(true);

        let target = 4;
        let localWorkouts = [];

        const calculateMetrics = (workoutsData, weeklyTarget) => {
            const now = new Date();
            const dayOfWeek = now.getDay(); 
            const diffToMonday = now.getDate() - dayOfWeek + (dayOfWeek === 0 ? -6 : 1);
            const firstDayOfWeek = new Date(now.getFullYear(), now.getMonth(), diffToMonday);
            firstDayOfWeek.setHours(0, 0, 0, 0);
            
            const weekWorkouts = workoutsData.filter(w => w.createdAt >= firstDayOfWeek && w.sessionType !== 'cardio');
            const effectiveSets = weekWorkouts.reduce((acc, w) => {
                return acc + (w.exercises?.reduce((eAcc, ex) => {
                    return eAcc + (ex.sets?.filter(s => 
                        (s.setType === 'R' || !s.setType) && Number(s.rpe) >= 8
                    ).length || 0);
                }, 0) || 0);
            }, 0);

            const consistency = Math.min((weekWorkouts.length / weeklyTarget) * 100, 100);

            const today = new Date();
            today.setHours(0, 0, 0, 0);

            const getMonday = (d) => {
                const date = new Date(d);
                const day = date.getDay();
                const diff = date.getDate() - day + (day === 0 ? -6 : 1);
                const monday = new Date(date.setDate(diff));
                monday.setHours(0, 0, 0, 0);
                return monday;
            };

            const currentMonday = getMonday(today);

            const getUniqueDaysInWeekRange = (startOfWeek) => {
                const endOfWeek = new Date(startOfWeek);
                endOfWeek.setDate(endOfWeek.getDate() + 7);
                
                const weekWorkouts = workoutsData.filter(w => {
                    return w.createdAt >= startOfWeek && w.createdAt < endOfWeek && w.sessionType !== 'cardio';
                });
                
                const uniqueDays = new Set(weekWorkouts.map(w => w.createdAt.toDateString()));
                return uniqueDays.size;
            };

            const currentWeekSessions = getUniqueDaysInWeekRange(currentMonday);
            const needed = weeklyTarget - currentWeekSessions;

            let currentDayOfWeek = today.getDay();
            if (currentDayOfWeek === 0) currentDayOfWeek = 7; // Monday = 1, Sunday = 7

            const dateStrings = [...new Set(workoutsData.filter(w => w.sessionType !== 'cardio').map(w => w.createdAt.toDateString()))];
            const trainedToday = dateStrings.includes(today.toDateString());
            const remainingDaysToTrain = (8 - currentDayOfWeek) - (trainedToday ? 1 : 0);

            let currentStreak = 0;
            let currentWeekIsAlive = true;

            if (needed > remainingDaysToTrain) {
                currentWeekIsAlive = false;
                currentStreak = 0;
            } else {
                currentStreak = currentWeekSessions;
            }

            // Si la semana actual sigue viva, sumamos las sesiones de las semanas consecutivas pasadas completadas
            if (currentWeekIsAlive) {
                let i = 1;
                while (true) {
                    const pastWeekMonday = new Date(currentMonday);
                    pastWeekMonday.setDate(pastWeekMonday.getDate() - i * 7);
                    
                    const pastWeekSessions = getUniqueDaysInWeekRange(pastWeekMonday);
                    if (pastWeekSessions >= weeklyTarget) {
                        currentStreak += pastWeekSessions;
                        i++;
                    } else {
                        break;
                    }
                }
            }

            setMetrics({ 
                effectiveSetsWeek: effectiveSets, 
                sessionsWeek: weekWorkouts.length,
                consistencyScore: Math.round(consistency),
                targetSessions: weeklyTarget,
                currentStreak: currentStreak
            });
            setLoading(false);
        };

        const settingsRef = doc(db, 'user_settings', auth.currentUser.uid);
        const unsubSettings = onSnapshot(settingsRef, (settingsSnap) => {
            if (settingsSnap.exists()) {
                const data = settingsSnap.data();
                if (data.availableDays && Array.isArray(data.availableDays) && data.availableDays.length > 0) {
                    target = data.availableDays.length;
                } else if (data.weeklyTarget) {
                    target = data.weeklyTarget;
                } else if (data.monthlyTarget) {
                    target = Math.max(1, Math.round(data.monthlyTarget / 4));
                }

            }
            if (!loading || localWorkouts.length > 0) {
                calculateMetrics(localWorkouts, target);
            }
        }, (err) => console.error(err));


        const q = query(
            collection(db, 'workouts'),
            where('userId', '==', auth.currentUser.uid),
            orderBy('createdAt', 'desc'),
            limit(100)
        );
        const unsubWorkouts = onSnapshot(q, (querySnapshot) => {
            localWorkouts = querySnapshot.docs.map(d => ({
                ...d.data(),
                createdAt: d.data().createdAt?.toDate() || new Date()
            }));
            calculateMetrics(localWorkouts, target);
        }, (err) => {
            console.error(err);
            setLoading(false);
        });

        return () => {
            unsubSettings();
            unsubWorkouts();
        };
    }, []);

    return { metrics, loading };
};
