import React, { useState, useEffect, useMemo } from 'react';
import { db } from '../firebase';
import { authSession } from '../data/session';
import { isApiMode } from '../data/source';
import { getSettings, mergeSettings } from '../data/repos/settings';
import { listCustomExercises } from '../data/repos/customExercises';
import { listBodyWeight } from '../data/repos/bodyWeight';
import { useWorkouts } from '../context/WorkoutsContext';
import { collection, query, where, getDocs, doc, getDoc, setDoc, deleteField, writeBatch, Timestamp, serverTimestamp } from 'firebase/firestore';
import { Settings2 } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';

// UI Components
import { Badge } from './ui/Badge';
import { EXERCISES } from '../db/exercises';

// Modular Components
import UserProfileSettings from './settings/UserProfileSettings';
import ReportBuilder from './settings/ReportBuilder';
import LibraryManager from './settings/LibraryManager';
import DataSourceSetting from './settings/DataSourceSetting';
import { useToast } from './ui/Toast';
import { getCanonicalDisplayName, resolveExercise } from '../utils/exerciseResolution';
import { getTimeZone } from '../utils/pushSubscription';
import { BACKUP_COLLECTIONS, buildBackup, parseBackup, selectNewBackupDocuments } from '../utils/backupJson';
import { exportApiRecords, existingApiIds, importApiDocuments } from '../data/apiBackup';
import { useConfirm } from './ui/ConfirmDialog';

const ExportView = () => {
  const toast = useToast();
  const confirm = useConfirm();
  const [activeTab, setActiveTab] = useState('preferences');
  const { workouts, loading: workoutsLoading } = useWorkouts();
  const [loading, setLoading] = useState(true);

  const [weeklyTarget, setWeeklyTarget] = useState(4);
  const [notificationEnabled, setNotificationEnabled] = useState(false);
  const [restPushEnabled, setRestPushEnabled] = useState(false);
  const [notificationTime, setNotificationTime] = useState('18:00');
  const [notificationDays, setNotificationDays] = useState([1, 2, 3, 4, 5, 6, 0]); // 0=Sun, 1=Mon...
  const [savingPrefs, setSavingPrefs] = useState(false);

  const [weightEntries, setWeightEntries] = useState([]);

  const [customExercises, setCustomExercises] = useState([]);
  const [backupBusy, setBackupBusy] = useState(false);

  const saveBackupFile = (backup) => {
    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a'); anchor.href = url; anchor.download = `zenithfit_backup_${new Date().toISOString().slice(0, 10)}.json`; anchor.click(); URL.revokeObjectURL(url);
  };

  const downloadBackup = async () => {
    if (!authSession.currentUser) return;
    setBackupBusy(true);
    try {
      const uid = authSession.currentUser.uid;
      if (isApiMode()) {
        saveBackupFile(buildBackup(await exportApiRecords(uid)));
        toast('Copia JSON descargada.', 'success');
        return;
      }
      const queries = await Promise.all([
        ...['workouts', 'routines', 'weekly_templates', 'custom_exercises', 'streak_protections'].map(name => getDocs(query(collection(db, name), where('userId', '==', uid)))),
        getDoc(doc(db, 'weekly_plans', uid)),
        getDocs(collection(db, 'weight_logs', uid, 'entries'))
      ]);
      const names = ['workouts', 'routines', 'weekly_templates', 'custom_exercises', 'streak_protections'];
      const records = Object.fromEntries(names.map((name, i) => [name, queries[i].docs.map(d => ({ id: d.id, ...d.data() }))]));
      records.weekly_plans = queries[5].exists() ? [{ id: queries[5].id, ...queries[5].data() }] : [];
      records.weight_logs = queries[6].docs.map(d => ({ id: d.id, ...d.data() }));
      saveBackupFile(buildBackup(records));
      toast('Copia JSON descargada.', 'success');
    } catch (error) { console.error(error); toast('No se pudo exportar la copia.', 'error'); }
    finally { setBackupBusy(false); }
  };

  const importBackup = async (event) => {
    const file = event.target.files?.[0]; event.target.value = '';
    if (!file || !authSession.currentUser) return;
    setBackupBusy(true);
    try {
      const parsed = parseBackup(await file.text(), authSession.currentUser.uid);
      if (isApiMode()) {
        const uid = authSession.currentUser.uid;
        const existing = await existingApiIds(uid, parsed);
        const totals = BACKUP_COLLECTIONS.map(name => `${name}: ${parsed[name].filter(x => !existing[name].has(x.id)).length} nuevos, ${existing[name].size} existentes`).join('\n');
        const newDocuments = selectNewBackupDocuments(parsed, existing);
        const count = BACKUP_COLLECTIONS.reduce((sum, name) => sum + newDocuments[name].length, 0);
        const accepted = await confirm({ title: 'Importar copia JSON', message: `${totals}\n\nSe añadirán ${count} documentos sin sobrescribir los existentes.`, confirmLabel: 'Importar' });
        if (!accepted) return;
        const added = await importApiDocuments(uid, newDocuments, [...existing.routines]);
        toast(`Importación completada: ${added} documentos añadidos.`, 'success');
        return;
      }
      const existing = {};
      for (const name of BACKUP_COLLECTIONS) {
        const refs = name === 'weight_logs' ? collection(db, 'weight_logs', authSession.currentUser.uid, 'entries') : name === 'weekly_plans' ? null : collection(db, name);
        const ids = parsed[name].map(item => item.id);
        existing[name] = new Set();
        if (name === 'weekly_plans') { if (ids.length && (await getDoc(doc(db, name, authSession.currentUser.uid))).exists()) existing[name].add(ids[0]); }
        else if (ids.length) { const snaps = await Promise.all(ids.map(id => getDoc(doc(refs, id)))); snaps.forEach((snap, i) => { if (snap.exists()) existing[name].add(ids[i]); }); }
      }
      const totals = BACKUP_COLLECTIONS.map(name => `${name}: ${parsed[name].filter(x => !existing[name].has(x.id)).length} nuevos, ${existing[name].size} existentes`).join('\n');
      const newDocuments = selectNewBackupDocuments(parsed, existing);
      const toImport = BACKUP_COLLECTIONS.flatMap(name => newDocuments[name].map(item => ({ name, item })));
      const accepted = await confirm({ title: 'Importar copia JSON', message: `${totals}\n\nSe añadirán ${toImport.length} documentos sin sobrescribir los existentes.`, confirmLabel: 'Importar' });
      if (!accepted) return;
      for (let start = 0; start < toImport.length; start += 400) {
        const batch = writeBatch(db);
        toImport.slice(start, start + 400).forEach(({ name, item }) => {
          const { id, ...data } = item;
          const path = name === 'weight_logs' ? doc(db, 'weight_logs', authSession.currentUser.uid, 'entries', id) : name === 'weekly_plans' ? doc(db, name, authSession.currentUser.uid) : doc(db, name, id);
          const convert = value => value instanceof Date ? Timestamp.fromDate(value) : Array.isArray(value) ? value.map(convert) : value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).map(([key, child]) => [key, convert(child)])) : value;
          const prepared = convert({ ...data, ...(name === 'weekly_plans' ? { id: authSession.currentUser.uid } : {}), ...(['workouts', 'routines', 'weekly_templates', 'custom_exercises', 'streak_protections'].includes(name) ? { userId: authSession.currentUser.uid } : {}) });
          if (name === 'streak_protections') { prepared.createdAt = serverTimestamp(); prepared.updatedAt = serverTimestamp(); }
          batch.set(path, prepared);
        });
        await batch.commit();
      }
      toast(`Importación completada: ${toImport.length} documentos añadidos.`, 'success');
    } catch (error) { console.error(error); toast(error.message || 'No se pudo importar la copia.', 'error'); }
    finally { setBackupBusy(false); }
  };

  useEffect(() => {
    const fetchData = async () => {
      if (!authSession.currentUser) return;
      try {
        const uid = authSession.currentUser.uid;
        const settingsData = await getSettings(uid);

        // Ejercicios propios, para asignar bien grupo muscular y tipo
        setCustomExercises(await listCustomExercises(uid));

        try {
          setWeightEntries(await listBodyWeight(uid));
        } catch (err) {
          console.warn('No weight log entries:', err);
        }

        if (settingsData) {
            const data = settingsData;
            if (data.weeklyTarget) setWeeklyTarget(data.weeklyTarget);
            if (data.notificationEnabled !== undefined) setNotificationEnabled(data.notificationEnabled);
            setRestPushEnabled(data.restPushEnabled === true);
            if (data.notificationTime) setNotificationTime(data.notificationTime);
            if (data.notificationDays) setNotificationDays(data.notificationDays);

            // Clean legacy plaintext mcpKey from user_settings document if present
            if (data.mcpKey && !isApiMode()) {
                try {
                    await setDoc(doc(db, 'user_settings', uid), { mcpKey: deleteField() }, { merge: true });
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
      if (!authSession.currentUser) return;
      setSavingPrefs(true);
      try {
          await mergeSettings(authSession.currentUser.uid, {
              notificationEnabled,
              restPushEnabled,
              notificationTime,
              notificationDays,
              timeZone: getTimeZone(),
              ...(isApiMode() ? {} : { mcpKey: deleteField() }), // Delete legacy plaintext key if exists
              updatedAt: new Date()
          });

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

  if (loading || workoutsLoading) return null;

  return (
    <div className="max-w-[1200px] mx-auto px-4 md:px-8 pt-5 md:pt-10 pb-8 select-none text-left">
      <h1 className="reveal text-2xl md:text-4xl font-display font-bold tracking-tight text-white mb-4">Ajustes</h1>

      <DataSourceSetting />

      <section className="mb-6 rounded-2xl border border-line bg-surface p-4">
        <h2 className="font-semibold text-white">Copia de seguridad</h2>
        <p className="mt-1 text-sm text-ink-2">Exporta o restaura tus datos en formato JSON.</p>
        <div className="mt-3 flex flex-wrap gap-3">
          <button type="button" disabled={backupBusy} onClick={downloadBackup} className="rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-black disabled:opacity-50">Exportar copia JSON</button>
          <label className="cursor-pointer rounded-xl bg-surface-2 px-4 py-2 text-sm font-semibold text-white">Importar copia JSON<input className="sr-only" type="file" accept="application/json,.json" disabled={backupBusy} onChange={importBackup} /></label>
        </div>
      </section>

      <div className="flex bg-surface-2 p-1.5 rounded-2xl mb-8 md:mb-12 max-w-lg mx-auto md:mx-0">
        <button onClick={() => setActiveTab('preferences')} className={`flex-1 py-3 text-xs font-semibold rounded-xl transition-all ${activeTab === 'preferences' ? 'bg-accent text-black ' : 'text-ink-2 hover:text-white'}`}>General</button>
        <button onClick={() => setActiveTab('library')} className={`flex-1 py-3 text-xs font-semibold rounded-xl transition-all ${activeTab === 'library' ? 'bg-accent text-black ' : 'text-ink-2 hover:text-white'}`}>Biblioteca</button>
        <button onClick={() => setActiveTab('export')} className={`flex-1 py-3 text-xs font-semibold rounded-xl transition-all ${activeTab === 'export' ? 'bg-accent text-black ' : 'text-ink-2 hover:text-white'}`}>Reportes</button>
      </div>

      <AnimatePresence mode="wait">
        {activeTab === 'preferences' ? (
            <UserProfileSettings
                notificationEnabled={notificationEnabled}
                setNotificationEnabled={setNotificationEnabled}
                restPushEnabled={restPushEnabled}
                setRestPushEnabled={setRestPushEnabled}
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
