import React, { useState, useEffect, useMemo } from 'react';
import { db, auth } from '../firebase';
import { collection, query, where, getDocs, orderBy, doc, getDoc, setDoc, deleteField } from 'firebase/firestore';
import { Settings2 } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';

// UI Components
import { Badge } from './ui/Badge';
import { EXERCISES } from '../db/exercises';

// Modular Components
import UserProfileSettings from './settings/UserProfileSettings';
import ReportBuilder from './settings/ReportBuilder';
import LibraryManager from './settings/LibraryManager';
import { useToast } from './ui/Toast';
import { getCanonicalDisplayName, resolveExercise } from '../utils/exerciseResolution';

const ExportView = () => {
  const toast = useToast();
  const [activeTab, setActiveTab] = useState('preferences');
  const [workouts, setWorkouts] = useState([]);
  const [loading, setLoading] = useState(true);

  const [weeklyTarget, setWeeklyTarget] = useState(4);
  const [notificationEnabled, setNotificationEnabled] = useState(false);
  const [notificationTime, setNotificationTime] = useState('18:00');
  const [notificationDays, setNotificationDays] = useState([1, 2, 3, 4, 5, 6, 0]); // 0=Sun, 1=Mon...
  const [savingPrefs, setSavingPrefs] = useState(false);

  const [weightEntries, setWeightEntries] = useState([]);

  const [customExercises, setCustomExercises] = useState([]);

  useEffect(() => {
    const fetchData = async () => {
      if (!auth.currentUser) return;
      try {
        const settingsRef = doc(db, 'user_settings', auth.currentUser.uid);
        const settingsSnap = await getDoc(settingsRef);

        // Fetch custom exercises to map muscle groups & types correctly
        const qCustom = query(collection(db, 'custom_exercises'), where('userId', '==', auth.currentUser.uid));
        const customSnap = await getDocs(qCustom);
        const customDocs = customSnap.docs.map(d => d.data());
        setCustomExercises(customDocs);

        const q = query(collection(db, 'workouts'), where('userId', '==', auth.currentUser.uid), orderBy('createdAt', 'desc'));
        const querySnapshot = await getDocs(q);
        const data = querySnapshot.docs.map(document => ({
          id: document.id,
          ...document.data(),
          createdAt: document.data().createdAt?.toDate() || new Date()
        }));
        setWorkouts(data);

        try {
          const weightRef = collection(db, 'weight_logs', auth.currentUser.uid, 'entries');
          const weightSnap = await getDocs(query(weightRef, orderBy('date', 'asc')));
          setWeightEntries(weightSnap.docs.map(d => ({ id: d.id, ...d.data() })));
        } catch (err) {
          console.warn('No weight log entries:', err);
        }

        if (settingsSnap.exists()) {
            const data = settingsSnap.data();
            if (data.weeklyTarget) setWeeklyTarget(data.weeklyTarget);
            if (data.notificationEnabled !== undefined) setNotificationEnabled(data.notificationEnabled);
            if (data.notificationTime) setNotificationTime(data.notificationTime);
            if (data.notificationDays) setNotificationDays(data.notificationDays);

            // Clean legacy plaintext mcpKey from user_settings document if present
            if (data.mcpKey) {
                try {
                    await setDoc(settingsRef, { mcpKey: deleteField() }, { merge: true });
                } catch (mcpErr) {
                    console.warn('Could not remove legacy mcpKey from user_settings:', mcpErr);
                }
            }
        }
      } catch (err) {
        console.error(err);
      } finally {
        setLoading(false);
      }
    };
    fetchData();
  }, []);

  const savePreferences = async () => {
      if (!auth.currentUser) return;
      setSavingPrefs(true);
      try {
          const settingsRef = doc(db, 'user_settings', auth.currentUser.uid);
          await setDoc(settingsRef, {
              weeklyTarget: Number(weeklyTarget) || 4,
              notificationEnabled,
              notificationTime,
              notificationDays,
              mcpKey: deleteField(), // Delete legacy plaintext key if exists
              updatedAt: new Date()
          }, { merge: true });

          toast('Preferencias guardadas.', 'success');
      } catch (e) {
          console.error(e);
      } finally {
          setSavingPrefs(false);
      }
  };

  const exerciseNames = useMemo(() => {
    const set = new Set();
    workouts.forEach(w => w.exercises?.forEach(ex => {
      const name = getCanonicalDisplayName(ex);
      if (name) set.add(name.trim());
    }));
    return Array.from(set).sort();
  }, [workouts]);

  const muscleNames = useMemo(() => {
    const set = new Set(Object.keys(EXERCISES));
    const known = {};
    Object.values(EXERCISES).flat().forEach(ex => { known[ex.name.trim().toUpperCase()] = ex.muscle; });
    customExercises.forEach(ex => { if (ex.name) known[ex.name.trim().toUpperCase()] = ex.muscle; });
    workouts.forEach(w => w.exercises?.forEach(ex => {
      const canonical = getCanonicalDisplayName(ex) || '';
      const resolved = resolveExercise(ex);
      set.add(resolved.muscle || ex.muscle || ex.muscleGroup || known[canonical.toUpperCase()] || 'OTROS');
    }));
    return Array.from(set);
  }, [workouts, customExercises]);

  const athleteConfig = useMemo(
    () => ({ weeklyTarget: Number(weeklyTarget) || 4, notificationEnabled, notificationTime, notificationDays }),
    [weeklyTarget, notificationEnabled, notificationTime, notificationDays]
  );

  if (loading) return null;

  return (
    <div className="max-w-[1200px] mx-auto px-4 md:px-[5%] py-8 md:py-16 pb-32 select-none text-left">
      <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="mb-8 md:mb-12 text-center md:text-left">
        <div className="flex items-center justify-center md:justify-start gap-2 mb-4">
            <Settings2 size={14} className="text-accent" />
            <Badge variant="muted" className="text-[0.55rem] md:text-xs tracking-[0.2em] font-black uppercase">System Preferences</Badge>
        </div>
        <h1 className="text-4xl md:text-8xl font-display font-black leading-[0.85] tracking-tighter bg-zenith-gradient bg-clip-text text-transparent uppercase py-1">
          CONTROL<br/>CENTER.
        </h1>
      </motion.div>

      <div className="flex bg-white/5 p-1.5 rounded-2xl mb-8 md:mb-12 max-w-lg mx-auto md:mx-0">
        <button onClick={() => setActiveTab('preferences')} className={`flex-1 py-3 text-[0.65rem] md:text-xs font-black uppercase tracking-widest rounded-xl transition-all ${activeTab === 'preferences' ? 'bg-accent text-black shadow-[0_0_20px_rgba(var(--accent-rgb),0.3)]' : 'text-white/40 hover:text-white'}`}>Atleta</button>
        <button onClick={() => setActiveTab('library')} className={`flex-1 py-3 text-[0.65rem] md:text-xs font-black uppercase tracking-widest rounded-xl transition-all ${activeTab === 'library' ? 'bg-accent text-black shadow-[0_0_20px_rgba(var(--accent-rgb),0.3)]' : 'text-white/40 hover:text-white'}`}>Biblioteca</button>
        <button onClick={() => setActiveTab('export')} className={`flex-1 py-3 text-[0.65rem] md:text-xs font-black uppercase tracking-widest rounded-xl transition-all ${activeTab === 'export' ? 'bg-accent text-black shadow-[0_0_20px_rgba(var(--accent-rgb),0.3)]' : 'text-white/40 hover:text-white'}`}>Reportes</button>
      </div>

      <AnimatePresence mode="wait">
        {activeTab === 'preferences' ? (
            <UserProfileSettings
                weeklyTarget={weeklyTarget}
                setWeeklyTarget={setWeeklyTarget}
                notificationEnabled={notificationEnabled}
                setNotificationEnabled={setNotificationEnabled}
                notificationTime={notificationTime}
                setNotificationTime={setNotificationTime}
                notificationDays={notificationDays}
                setNotificationDays={setNotificationDays}
                onSave={savePreferences}
                isSaving={savingPrefs}
            />
        ) : activeTab === 'library' ? (
            <LibraryManager />
        ) : (
            <ReportBuilder
                workouts={workouts}
                weightEntries={weightEntries}
                customExercises={customExercises}
                athleteConfig={athleteConfig}
                muscles={muscleNames}
                exercises={exerciseNames}
            />
        )}
      </AnimatePresence>
    </div>
  );
};

export default ExportView;
