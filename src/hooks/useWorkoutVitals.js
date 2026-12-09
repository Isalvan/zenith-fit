import { useEffect, useState } from 'react';
import { doc, onSnapshot } from 'firebase/firestore';
import { db, auth } from '../firebase';

/** Constantes del reloj de un entreno (workout_vitals/{uid}/workouts/{id}), o null si no hay. */
export function useWorkoutVitals(workoutId) {
    // Se guarda con su id: al cambiar de entreno no se ve un instante el dato del anterior.
    const [state, setState] = useState({ id: null, vitals: null });

    useEffect(() => {
        const uid = auth.currentUser?.uid;
        if (!uid || !workoutId) return undefined;
        const id = String(workoutId);
        return onSnapshot(doc(db, 'workout_vitals', uid, 'workouts', id), (snap) => {
            setState({ id, vitals: snap.exists() ? snap.data() : null });
        }, (error) => {
            console.error('useWorkoutVitals:', error);
            setState({ id, vitals: null });
        });
    }, [workoutId]);

    return workoutId && state.id === String(workoutId) ? state.vitals : null;
}
