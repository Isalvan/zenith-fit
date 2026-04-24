import { doc, getDoc, updateDoc, setDoc, collection, query, where, getDocs, orderBy } from 'firebase/firestore';
import { db } from '../firebase';

export const checkAchievements = async (uid, workoutData) => {
  if (!uid) return null;

  const statsRef = doc(db, 'users', uid, 'stats', 'achievements');
  const statsSnap = await getDoc(statsRef);
  let currentStats = statsSnap.exists() ? statsSnap.data() : {
    sessions_total: 0,
    max_session_volume: 0,
    prs_beaten_count: 0,
    weekly_streak_current: 0,
    weekly_streak_best: 0,
    unlocked_ids: []
  };

  const newUnlocks = [];
  const sessionVolume = workoutData.exercises.reduce((acc, ex) => 
    acc + ex.sets.reduce((sAcc, s) => sAcc + (Number(s.weight) * Number(s.reps) || 0), 0), 0);
  
  const maxWeightInSession = workoutData.exercises.reduce((acc, ex) => 
    Math.max(acc, ex.sets.reduce((sAcc, s) => Math.max(sAcc, Number(s.weight) || 0), 0)), 0);

  const totalSetsInSession = workoutData.exercises.reduce((acc, ex) => acc + (ex.sets?.length || 0), 0);

  // 1. PR Check: compare session max weight per exercise against stored personal bests
  const pbRef = doc(db, 'users', uid, 'stats', 'personal_bests');
  const pbSnap = await getDoc(pbRef);
  const personalBests = pbSnap.exists() ? pbSnap.data() : {};
  const updatedPersonalBests = { ...personalBests };

  let prsHitInSession = 0;
  workoutData.exercises.forEach(ex => {
    const sessionMax = ex.sets?.reduce((max, s) => Math.max(max, Number(s.weight) || 0), 0) || 0;
    if (sessionMax > 0 && sessionMax > (personalBests[ex.name] || 0)) {
      prsHitInSession++;
      updatedPersonalBests[ex.name] = sessionMax;
    }
  });

  await setDoc(pbRef, updatedPersonalBests);
  const totalPRs = (currentStats.prs_beaten_count || 0) + prsHitInSession;

  // Update stats
  const updatedStats = {
    ...currentStats,
    sessions_total: (currentStats.sessions_total || 0) + 1,
    max_session_volume: Math.max(currentStats.max_session_volume || 0, sessionVolume),
    max_weight_lifted: Math.max(currentStats.max_weight_lifted || 0, maxWeightInSession),
    total_sets_lifetime: (currentStats.total_sets_lifetime || 0) + totalSetsInSession,
    prs_beaten_count: totalPRs,
    unlocked_ids: currentStats.unlocked_ids || []
  };

  // Basic Tiers
  if (totalPRs >= 1 && !updatedStats.unlocked_ids.includes('pr_slayer_1')) newUnlocks.push('pr_slayer_1');
  if (totalPRs >= 10 && !updatedStats.unlocked_ids.includes('pr_slayer_10')) newUnlocks.push('pr_slayer_10');
  if (sessionVolume >= 1000 && !updatedStats.unlocked_ids.includes('ton_club')) newUnlocks.push('ton_club');

  updatedStats.unlocked_ids = [...updatedStats.unlocked_ids, ...newUnlocks];

  await setDoc(statsRef, updatedStats);

  return newUnlocks.length > 0 ? newUnlocks : null;
};

export const syncRetroactiveAchievements = async (uid) => {
  if (!uid) return;

  const workoutsQuery = query(
    collection(db, 'workouts'),
    where('userId', '==', uid),
    orderBy('createdAt', 'asc')
  );
  
  const snap = await getDocs(workoutsQuery);
  const workouts = snap.docs.map(d => d.data());

  if (workouts.length === 0) return;

  let sessions_total = workouts.length;
  let max_session_volume = 0;
  let max_weight_lifted = 0;
  let total_sets_lifetime = 0;
  let unlocked_ids = [];
  const personalBests = {};

  workouts.forEach(w => {
    const volume = w.exercises?.reduce((acc, ex) =>
      acc + (ex.sets?.reduce((sAcc, s) => sAcc + (Number(s.weight) * Number(s.reps) || 0), 0) || 0), 0) || 0;

    const maxWeight = w.exercises?.reduce((acc, ex) =>
      Math.max(acc, ex.sets?.reduce((sAcc, s) => Math.max(sAcc, Number(s.weight) || 0), 0) || 0), 0) || 0;

    const sessionSets = w.exercises?.reduce((acc, ex) => acc + (ex.sets?.length || 0), 0) || 0;

    if (volume > max_session_volume) max_session_volume = volume;
    if (maxWeight > max_weight_lifted) max_weight_lifted = maxWeight;
    total_sets_lifetime += sessionSets;

    w.exercises?.forEach(ex => {
      const exMax = ex.sets?.reduce((max, s) => Math.max(max, Number(s.weight) || 0), 0) || 0;
      if (exMax > (personalBests[ex.name] || 0)) personalBests[ex.name] = exMax;
    });
  });

  const pbRef = doc(db, 'users', uid, 'stats', 'personal_bests');
  await setDoc(pbRef, personalBests);

  const statsRef = doc(db, 'users', uid, 'stats', 'achievements');
  await setDoc(statsRef, {
    sessions_total,
    max_session_volume,
    max_weight_lifted,
    total_sets_lifetime,
    prs_beaten_count: 0, 
    weekly_streak_current: 0,
    weekly_streak_best: 0,
    unlocked_ids: [] // Let the UI handle logic or populate based on new tiers
  }, { merge: true });
};
