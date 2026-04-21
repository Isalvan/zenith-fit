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
            
            const weekWorkouts = workoutsData.filter(w => w.createdAt >= firstDayOfWeek);
            const effectiveSets = weekWorkouts.reduce((acc, w) => {
                return acc + (w.exercises?.reduce((eAcc, ex) => {
                    return eAcc + (ex.sets?.filter(s => 
                        (s.setType === 'R' || !s.setType) && Number(s.rpe) >= 8
                    ).length || 0);
                }, 0) || 0);
            }, 0);

            const consistency = Math.min((weekWorkouts.length / weeklyTarget) * 100, 100);

            const dateStrings = [...new Set(workoutsData.map(w => w.createdAt.toDateString()))];
            let currentStreak = 0;
            let d = new Date();
            d.setHours(0,0,0,0);
            
            if (dateStrings.includes(d.toDateString())) {
                currentStreak++;
                d.setDate(d.getDate() - 1);
            } else {
                d.setDate(d.getDate() - 1);
                if (dateStrings.includes(d.toDateString())) {
                    currentStreak++;
                    d.setDate(d.getDate() - 1);
                }
            }
            while (dateStrings.includes(d.toDateString()) && currentStreak > 0) {
                currentStreak++;
                d.setDate(d.getDate() - 1);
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
                if (settingsSnap.data().weeklyTarget) {
                    target = settingsSnap.data().weeklyTarget;
                } else if (settingsSnap.data().monthlyTarget) {
                    target = Math.max(1, Math.round(settingsSnap.data().monthlyTarget / 4));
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
            limit(20)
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
