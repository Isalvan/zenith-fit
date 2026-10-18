import { useState, useEffect, useMemo } from 'react';
import { db, auth } from '../firebase';
import { onSnapshot, doc } from 'firebase/firestore';
import { useWorkouts } from '../context/WorkoutsContext';
import { calculateCanonicalStreak } from '../utils/streakCalculator';
import { toDateId } from '../utils/dateUtils';

const WEEK_LABELS = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];
const EMPTY_PROTECTIONS = [];

export const useDashboardMetrics = (protections = EMPTY_PROTECTIONS) => {
    const { workouts, loading } = useWorkouts();
    const uid = auth.currentUser?.uid;
    const [settings, setSettings] = useState({ uid: null, target: 4 });
    const [day, setDay] = useState(0);
    const target = settings.uid === uid ? settings.target : 4;

    useEffect(() => {
        if (!uid) return;
        const settingsRef = doc(db, 'user_settings', uid);
        let weeklyTarget = 4;
        return onSnapshot(settingsRef, (settingsSnap) => {
            if (settingsSnap.exists()) {
                const data = settingsSnap.data();
                if (data.availableDays && Array.isArray(data.availableDays) && data.availableDays.length > 0) {
                    weeklyTarget = data.availableDays.length;
                } else if (data.weeklyTarget) {
                    weeklyTarget = data.weeklyTarget;
                } else if (data.monthlyTarget) {
                    weeklyTarget = Math.max(1, Math.round(data.monthlyTarget / 4));
                }
            }
            setSettings({ uid, target: weeklyTarget });
        }, (err) => console.error(err));
    }, [uid]);

    useEffect(() => {
        if (!uid) return;
        let midnightTimer;
        const scheduleMidnightRecalculation = () => {
            const now = new Date();
            const nextMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 1);
            midnightTimer = window.setTimeout(() => {
                setDay((previous) => previous + 1);
                scheduleMidnightRecalculation();
            }, nextMidnight.getTime() - now.getTime());
        };
        scheduleMidnightRecalculation();
        return () => window.clearTimeout(midnightTimer);
    }, [uid]);

    const metrics = useMemo(() => {
        const now = new Date();
        const dayOfWeek = now.getDay();
        const diffToMonday = now.getDate() - dayOfWeek + (dayOfWeek === 0 ? -6 : 1);
        const firstDayOfWeek = new Date(now.getFullYear(), now.getMonth(), diffToMonday);
        firstDayOfWeek.setHours(0, 0, 0, 0);

        const weekWorkouts = workouts.filter(w => w.createdAt >= firstDayOfWeek && w.sessionType !== 'cardio');
        const effectiveSets = weekWorkouts.reduce((acc, w) => {
            return acc + (w.exercises?.reduce((eAcc, ex) => {
                return eAcc + (ex.sets?.filter(s =>
                    (s.setType === 'R' || !s.setType) && Number(s.rpe) >= 8
                ).length || 0);
            }, 0) || 0);
        }, 0);
        const consistency = Math.min((weekWorkouts.length / target) * 100, 100);

        // Estado de cada día de la semana en curso (lunes a domingo)
        const todayId = toDateId(now);
        const trainedIds = new Set(
            workouts.filter(w => w.createdAt >= firstDayOfWeek).map(w => toDateId(w.createdAt))
        );
        const protectedIds = new Set((protections || []).map(p => p.date));
        const weekDays = WEEK_LABELS.map((label, i) => {
            const date = new Date(firstDayOfWeek.getFullYear(), firstDayOfWeek.getMonth(), firstDayOfWeek.getDate() + i);
            const id = toDateId(date);
            return {
                id,
                label,
                trained: trainedIds.has(id),
                protected: protectedIds.has(id),
                isToday: id === todayId,
                isFuture: id > todayId
            };
        });

        return {
            effectiveSetsWeek: effectiveSets,
            sessionsWeek: weekWorkouts.length,
            consistencyScore: Math.round(consistency),
            targetSessions: target,
            currentStreak: calculateCanonicalStreak({
                workouts,
                protections,
                weeklyTarget: target,
                referenceDate: now
            }),
            weekDays
        };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- El cambio de día fuerza el recálculo a medianoche.
    }, [workouts, protections, target, day]);

    return { metrics, loading };
};
