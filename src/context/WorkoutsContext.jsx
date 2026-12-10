import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { collection, onSnapshot, orderBy, query, where } from 'firebase/firestore';
import { db } from '../firebase';
import { onSessionChange } from '../data/session';
import { isApiMode } from '../data/source';
import { subscribeApiWorkouts } from '../data/repos/workouts';
import { getWorkoutDate } from '../utils/workoutDate';
import { getLocalWorkoutBackups, PERSISTENCE_EVENT } from '../utils/workoutPersistence';
import { overlayLocalWorkouts } from '../utils/workoutOverlay';

const EMPTY_WORKOUTS = [];
const DEFAULT_VALUE = { workouts: EMPTY_WORKOUTS, loading: false, error: null, hasPendingWrites: false, pendingWorkoutIds: [], syncReady: false };
const WorkoutsContext = createContext(DEFAULT_VALUE);

export const WorkoutsProvider = ({ children }) => {
  const [workouts, setWorkouts] = useState(EMPTY_WORKOUTS);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [pendingWorkoutIds, setPendingWorkoutIds] = useState([]);
  const [hasPendingWrites, setHasPendingWrites] = useState(false);
  const [syncReady, setSyncReady] = useState(false);

  useEffect(() => {
    let unsubscribeWorkouts;
    let subscription = 0;
    let pendingIds = new Set();
    const unsubscribeAuth = onSessionChange((user) => {
      unsubscribeWorkouts?.();
      unsubscribeWorkouts = undefined;
      const currentSubscription = ++subscription;
      setWorkouts(EMPTY_WORKOUTS);
      pendingIds = new Set();
      setPendingWorkoutIds([]);
      setHasPendingWrites(false);
      setSyncReady(false);
      setError(null);
      setLoading(!!user);
      if (!user) return;

      if (isApiMode()) {
        // Lo del backend llega de la caché del dispositivo al instante y después de la red;
        // encima van los entrenos guardados aquí que aún no han subido.
        let serverList = null;
        const publish = () => {
          if (currentSubscription !== subscription || serverList === null) return;
          const backups = getLocalWorkoutBackups(user.uid);
          const merged = overlayLocalWorkouts(serverList, backups);
          const pending = backups.filter((backup) => backup.pending).map((backup) => backup.id);
          setWorkouts([...merged].sort((a, b) => b.createdAt - a.createdAt));
          setPendingWorkoutIds((previous) => (previous.length === pending.length && previous.every((id) => pending.includes(id)) ? previous : pending));
          setHasPendingWrites(pending.length > 0);
          setLoading(false);
        };
        const onPersistence = () => publish();
        window.addEventListener(PERSISTENCE_EVENT, onPersistence);
        const unsubscribeApi = subscribeApiWorkouts((list) => {
          if (currentSubscription !== subscription) return;
          serverList = list;
          setSyncReady(true);
          setError(null);
          publish();
        }, (err) => {
          if (currentSubscription !== subscription) return;
          if (serverList === null) {
            // Sin copia ni red: al menos los entrenos del dispositivo.
            serverList = [];
            publish();
          }
          setError(err);
          setLoading(false);
        });
        unsubscribeWorkouts = () => {
          window.removeEventListener(PERSISTENCE_EVENT, onPersistence);
          unsubscribeApi();
        };
        return;
      }

      const workoutsQuery = query(
        collection(db, 'workouts'),
        where('userId', '==', user.uid),
        orderBy('createdAt', 'desc')
      );
      unsubscribeWorkouts = onSnapshot(workoutsQuery, { includeMetadataChanges: true }, (snapshot) => {
        if (currentSubscription !== subscription) return;
        const ids = snapshot.docs.filter(document => document.metadata.hasPendingWrites).map(document => document.id);
        const nextPendingIds = new Set(ids);
        pendingIds = nextPendingIds;
        setHasPendingWrites(snapshot.metadata?.hasPendingWrites ?? ids.length > 0);
        setPendingWorkoutIds(previous => previous.length === ids.length && previous.every(id => nextPendingIds.has(id)) ? previous : ids);
        setSyncReady(snapshot.metadata?.fromCache === false);
        // docChanges sin metadatos evita ordenar y reconstruir el array por confirmaciones.
        if (snapshot.docChanges && snapshot.docChanges().length === 0) {
          setLoading(false);
          setError(null);
          return;
        }
        const normalized = snapshot.docs.map((document) => {
          const data = document.data({ serverTimestamps: 'estimate' });
          return {
            id: document.id,
            ...data,
            createdAt: getWorkoutDate(data),
            // Los metadatos viven aparte para mantener estable el array de datos.
            get hasPendingWrites() { return pendingIds.has(document.id); }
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

  const value = useMemo(() => ({ workouts, loading, error, hasPendingWrites, pendingWorkoutIds, syncReady }), [workouts, loading, error, hasPendingWrites, pendingWorkoutIds, syncReady]);
  return <WorkoutsContext.Provider value={value}>{children}</WorkoutsContext.Provider>;
};

// eslint-disable-next-line react-refresh/only-export-components -- El hook comparte el contexto del proveedor.
export const useWorkouts = () => useContext(WorkoutsContext);
