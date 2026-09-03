import { useState, useEffect } from 'react';
import { db, auth } from '../firebase';
import { collection, query, where, onSnapshot, orderBy, doc, limit } from 'firebase/firestore';
import { COLLECTIONS } from '../db/models';
import { calculateCanonicalStreak } from '../utils/streakCalculator';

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
        let localProtections = [];

        const calculateMetrics = (workoutsData, protectionsData, weeklyTarget) => {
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

            const currentStreak = calculateCanonicalStreak({
                workouts: workoutsData,
                protections: protectionsData,
                weeklyTarget,
                referenceDate: now
            });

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
            calculateMetrics(localWorkouts, localProtections, target);
        }, (err) => console.error(err));

        const qWorkouts = query(
            collection(db, 'workouts'),
            where('userId', '==', auth.currentUser.uid),
            orderBy('createdAt', 'desc'),
            limit(100)
        );
        const unsubWorkouts = onSnapshot(qWorkouts, (querySnapshot) => {
            localWorkouts = querySnapshot.docs.map(d => ({
                ...d.data(),
                createdAt: d.data().createdAt?.toDate() || new Date()
            }));
            calculateMetrics(localWorkouts, localProtections, target);
        }, (err) => {
            console.error(err);
            setLoading(false);
        });

        const qProtections = query(
            collection(db, COLLECTIONS.STREAK_PROTECTIONS, auth.currentUser.uid, 'entries'),
            orderBy('date', 'desc')
        );
        const unsubProtections = onSnapshot(qProtections, (querySnapshot) => {
            localProtections = querySnapshot.docs.map(d => ({
                id: d.id,
                ...d.data(),
                date: d.data().date || d.id
            }));
            calculateMetrics(localWorkouts, localProtections, target);
        }, (err) => {
            console.error(err);
            calculateMetrics(localWorkouts, localProtections, target);
        });

        return () => {
            unsubSettings();
            unsubWorkouts();
            unsubProtections();
        };
    }, []);

    return { metrics, loading };
};
