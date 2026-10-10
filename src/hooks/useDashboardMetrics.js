import { useState, useEffect } from 'react';
import { db, auth } from '../firebase';
import { collection, query, where, onSnapshot, orderBy, doc, limit } from 'firebase/firestore';
import { calculateCanonicalStreak } from '../utils/streakCalculator';
import { toDateId } from '../utils/dateUtils';

const WEEK_LABELS = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];

export const useDashboardMetrics = (protections = []) => {
    const [metrics, setMetrics] = useState({ 
        effectiveSetsWeek: 0, 
        sessionsWeek: 0,
        consistencyScore: 0,
        targetSessions: 4,
        currentStreak: 0,
        weekDays: []
    });
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        if (!auth.currentUser) return;
        // eslint-disable-next-line react-hooks/set-state-in-effect -- loading flag set before subscribing
        setLoading(true);

        let target = 4;
        let localWorkouts = [];
        let midnightTimer;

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

            // Estado de cada día de la semana en curso (lunes a domingo)
            const todayId = toDateId(now);
            const trainedIds = new Set(
                workoutsData.filter(w => w.createdAt >= firstDayOfWeek).map(w => toDateId(w.createdAt))
            );
            const protectedIds = new Set((protectionsData || []).map(p => p.date));
            const weekDays = WEEK_LABELS.map((label, i) => {
                const day = new Date(firstDayOfWeek.getFullYear(), firstDayOfWeek.getMonth(), firstDayOfWeek.getDate() + i);
                const id = toDateId(day);
                return {
                    id,
                    label,
                    trained: trainedIds.has(id),
                    protected: protectedIds.has(id),
                    isToday: id === todayId,
                    isFuture: id > todayId
                };
            });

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
                currentStreak: currentStreak,
                weekDays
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
            calculateMetrics(localWorkouts, protections, target);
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
            calculateMetrics(localWorkouts, protections, target);
        }, (err) => {
            console.error(err);
            setLoading(false);
        });

        const scheduleMidnightRecalculation = () => {
            const now = new Date();
            const nextMidnight = new Date(
                now.getFullYear(),
                now.getMonth(),
                now.getDate() + 1,
                0,
                0,
                1
            );
            midnightTimer = window.setTimeout(() => {
                calculateMetrics(localWorkouts, protections, target);
                scheduleMidnightRecalculation();
            }, nextMidnight.getTime() - now.getTime());
        };
        scheduleMidnightRecalculation();

        return () => {
            window.clearTimeout(midnightTimer);
            unsubSettings();
            unsubWorkouts();
        };
    }, [protections]);

    return { metrics, loading };
};
