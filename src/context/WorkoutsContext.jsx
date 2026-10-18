import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { collection, onSnapshot, orderBy, query, where } from 'firebase/firestore';
import { auth, db } from '../firebase';
import { getWorkoutDate } from '../utils/workoutDate';

const EMPTY_WORKOUTS = [];
const DEFAULT_VALUE = { workouts: EMPTY_WORKOUTS, loading: false, error: null };
const WorkoutsContext = createContext(DEFAULT_VALUE);

export const WorkoutsProvider = ({ children }) => {
  const [workouts, setWorkouts] = useState(EMPTY_WORKOUTS);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    let unsubscribeWorkouts;
    let subscription = 0;
    const unsubscribeAuth = onAuthStateChanged(auth, (user) => {
      unsubscribeWorkouts?.();
      unsubscribeWorkouts = undefined;
      const currentSubscription = ++subscription;
      setWorkouts(EMPTY_WORKOUTS);
      setError(null);
      setLoading(!!user);
      if (!user) return;

      const workoutsQuery = query(
        collection(db, 'workouts'),
        where('userId', '==', user.uid),
        orderBy('createdAt', 'desc')
      );
      unsubscribeWorkouts = onSnapshot(workoutsQuery, { includeMetadataChanges: true }, (snapshot) => {
        if (currentSubscription !== subscription) return;
        const normalized = snapshot.docs.map((document) => {
          const data = document.data({ serverTimestamps: 'estimate' });
          return {
            id: document.id,
            ...data,
            createdAt: getWorkoutDate(data),
            hasPendingWrites: document.metadata.hasPendingWrites
          };
        });
        normalized.sort((a, b) => b.createdAt - a.createdAt);
        setWorkouts(normalized);
        setLoading(false);
        setError(null);
      }, (err) => {
        if (currentSubscription !== subscription) return;
        setError(err);
        setLoading(false);
      });
    });

    return () => {
      subscription++;
      unsubscribeAuth();
      unsubscribeWorkouts?.();
    };
  }, []);

  const value = useMemo(() => ({ workouts, loading, error }), [workouts, loading, error]);
  return <WorkoutsContext.Provider value={value}>{children}</WorkoutsContext.Provider>;
};

// eslint-disable-next-line react-refresh/only-export-components -- El hook comparte el contexto del proveedor.
export const useWorkouts = () => useContext(WorkoutsContext);
