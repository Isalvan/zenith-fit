import React, { useState, useEffect } from 'react';
import { db, auth } from '../firebase';
import { collection, query, where, getDocs, orderBy, doc, getDoc, setDoc } from 'firebase/firestore';
import { Settings2 } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';

// UI Components
import { Badge } from './ui/Badge';
import { EXERCISES } from '../db/exercises';
import { COLLECTIONS } from '../db/models';
import { hashMcpToken, MCP_SCOPES } from '../mcp/tokenUtils';

// Modular Components
import UserProfileSettings from './settings/UserProfileSettings';
import DataLab from './settings/DataLab';
import LibraryManager from './settings/LibraryManager';
import { useToast } from './ui/Toast';
import { generateExportData as createExportData, generateMarkdownExport as createMarkdownExport } from '../utils/exportHelpers';
import { getCanonicalDisplayName, resolveExercise } from '../utils/exerciseResolution';

const ExportView = () => {
  const toast = useToast();
  const [activeTab, setActiveTab] = useState('preferences');
  const [workouts, setWorkouts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [exporting, setIsExporting] = useState(false);
  const [copied, setCopied] = useState(false);
  const [copiedMarkdown, setCopiedMarkdown] = useState(false);

  const [weeklyTarget, setWeeklyTarget] = useState(4);
  const [notificationEnabled, setNotificationEnabled] = useState(false);
  const [notificationTime, setNotificationTime] = useState('18:00');
  const [notificationDays, setNotificationDays] = useState([1, 2, 3, 4, 5, 6, 0]); // 0=Sun, 1=Mon...
  const [mcpKey, setMcpKey] = useState('');
  const [savingPrefs, setSavingPrefs] = useState(false);

  const [dateRange, setDateRange] = useState('all');
  const [lastNCount, setLastNCount] = useState('5');
  const [selectedMuscles, setSelectedMuscles] = useState([...Object.keys(EXERCISES), 'OTROS']);
  const [selectedStats, setSelectedStats] = useState(['volumen_total', 'repeticiones_totales', 'rpe_promedio', 'frecuencia_semanal']);
  const [selectedExercises, setSelectedExercises] = useState([]);

  const [presets, setPresets] = useState([]);
  const [activePresetName, setActivePresetName] = useState('');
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

        const uniqueEx = new Set();
        const uniqueMuscles = new Set(Object.keys(EXERCISES));

        // Pre-map for fallback (static + custom)
        const exerciseToMuscleMap = {};
        Object.values(EXERCISES).flat().forEach(ex => exerciseToMuscleMap[ex.name.toUpperCase()] = ex.muscle);
        customDocs.forEach(ex => {
          if (ex.name) exerciseToMuscleMap[ex.name.toUpperCase()] = ex.muscle;
        });

        data.forEach(w => w.exercises?.forEach(ex => {
            const canonicalName = getCanonicalDisplayName(ex);
            if (canonicalName) uniqueEx.add(canonicalName.trim());
            const resolved = resolveExercise(ex);
            const m = resolved.muscle || ex.muscle || ex.muscleGroup || exerciseToMuscleMap[canonicalName.toUpperCase()] || 'OTROS';
            uniqueMuscles.add(m);
        }));

        setSelectedExercises(Array.from(uniqueEx));
        setSelectedMuscles(Array.from(uniqueMuscles));

        const savedPresets = JSON.parse(localStorage.getItem('zenith_export_presets') || '[]');
        setPresets(savedPresets);
        if (settingsSnap.exists()) {
            const data = settingsSnap.data();
            if (data.weeklyTarget) setWeeklyTarget(data.weeklyTarget);
            if (data.notificationEnabled !== undefined) setNotificationEnabled(data.notificationEnabled);
            if (data.notificationTime) setNotificationTime(data.notificationTime);
            if (data.notificationDays) setNotificationDays(data.notificationDays);
            if (data.mcpKey) setMcpKey(data.mcpKey);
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
              mcpKey,
              updatedAt: new Date()
          }, { merge: true });

          // Si el usuario configuró o cambió la clave MCP, registrar el hash en mcp_tokens
          if (mcpKey && mcpKey.startsWith('zf_sk_')) {
              try {
                  const tokenHash = await hashMcpToken(mcpKey);
                  const tokenRef = doc(db, COLLECTIONS.MCP_TOKENS, tokenHash);
                  const expDate = new Date();
                  expDate.setDate(expDate.getDate() + 90);

                  await setDoc(tokenRef, {
                      tokenHash,
                      userId: auth.currentUser.uid,
                      name: 'ChatGPT / Cloudflare Worker Token',
                      scopes: [MCP_SCOPES.READ, MCP_SCOPES.WRITE],
                      createdAt: new Date().toISOString(),
                      expiresAt: expDate.toISOString(),
                      revokedAt: null,
                      lastUsedAt: null
                  }, { merge: true });
              } catch (tokenErr) {
                  console.warn('Error al guardar hash del token MCP:', tokenErr);
              }
          }

          toast('Preferencias guardadas.', 'success');
      } catch (e) {
          console.error(e);
      } finally {
          setSavingPrefs(false);
      }
  };

  const toggleSelection = (list, setList, item) => {
    if (list.includes(item)) setList(list.filter(i => i !== item));
    else setList([...list, item]);
  };

  const generateExportData = () => {
    return createExportData(workouts, {
      dateRange,
      lastNCount,
      selectedMuscles,
      selectedExercises,
      selectedStats,
      weeklyTarget,
      notificationEnabled,
      notificationTime,
      notificationDays,
      weightEntries,
      customExercises
    });
  };

  const generateMarkdownExport = () => {
    const exportObject = generateExportData();
    return createMarkdownExport(exportObject);
  };

  const handleExportMarkdown = () => {
    setIsExporting(true);
    const md = generateMarkdownExport();
    const dataStr = "data:text/markdown;charset=utf-8," + encodeURIComponent(md);
    const downloadAnchorNode = document.createElement('a');
    downloadAnchorNode.setAttribute("href", dataStr);
    downloadAnchorNode.setAttribute("download", `zenith_ai_export_${new Date().getTime()}.md`);
    document.body.appendChild(downloadAnchorNode);
    downloadAnchorNode.click();
    downloadAnchorNode.remove();
    setIsExporting(false);
  };

  const handleExport = () => {
    setIsExporting(true);
    const exportObject = generateExportData();
    const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(exportObject, null, 2));
    const downloadAnchorNode = document.createElement('a');
    downloadAnchorNode.setAttribute("href", dataStr);
    downloadAnchorNode.setAttribute("download", `zenith_ai_export_${new Date().getTime()}.json`);
    document.body.appendChild(downloadAnchorNode);
    downloadAnchorNode.click();
    downloadAnchorNode.remove();
    setIsExporting(false);
  };

  const handleCopy = async () => {
    setIsExporting(true);
    const exportObject = generateExportData();
    try {
        await navigator.clipboard.writeText(JSON.stringify(exportObject, null, 2));
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
    } catch (err) {
        console.error(err);
    } finally { setIsExporting(false); }
  };

  const handleCopyMarkdown = async () => {
    setIsExporting(true);
    const md = generateMarkdownExport();
    try {
        await navigator.clipboard.writeText(md);
        setCopiedMarkdown(true);
        setTimeout(() => setCopiedMarkdown(false), 2000);
    } catch (err) {
        console.error(err);
    } finally { setIsExporting(false); }
  };

  const savePreset = () => {
    if (!activePresetName) return toast("Escribe un nombre para el preset.", 'warning');
    const newPreset = { name: activePresetName, dateRange, lastNCount, selectedMuscles, selectedStats, selectedExercises };
    const updatedPresets = [...presets.filter(p => p.name !== activePresetName), newPreset];
    setPresets(updatedPresets);
    localStorage.setItem('zenith_export_presets', JSON.stringify(updatedPresets));
  };

  const loadPreset = (p) => {
    setDateRange(p.dateRange);
    if (p.lastNCount) setLastNCount(p.lastNCount);
    setSelectedMuscles(p.selectedMuscles);
    setSelectedStats(p.selectedStats);
    setSelectedExercises(p.selectedExercises);
    setActivePresetName(p.name);
  };

  const getAllUniqueExercises = () => {
    const set = new Set();
    workouts.forEach(w => w.exercises?.forEach(ex => {
      if (ex.name) set.add(ex.name.trim());
    }));
    return Array.from(set).sort();
  };

  const getAllUniqueMuscles = () => {
    const set = new Set(Object.keys(EXERCISES));
    const exerciseToMuscleMap = {};
    Object.values(EXERCISES).flat().forEach(ex => exerciseToMuscleMap[ex.name.trim().toUpperCase()] = ex.muscle);
    customExercises.forEach(ex => {
      if (ex.name) exerciseToMuscleMap[ex.name.trim().toUpperCase()] = ex.muscle;
    });

    workouts.forEach(w => w.exercises?.forEach(ex => {
        const exNameClean = ex.name ? ex.name.trim() : '';
        const m = ex.muscle || ex.muscleGroup || exerciseToMuscleMap[exNameClean.toUpperCase()] || 'OTROS';
        set.add(m);
    }));
    return Array.from(set);
  };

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
        <button onClick={() => setActiveTab('export')} className={`flex-1 py-3 text-[0.65rem] md:text-xs font-black uppercase tracking-widest rounded-xl transition-all ${activeTab === 'export' ? 'bg-accent text-black shadow-[0_0_20px_rgba(var(--accent-rgb),0.3)]' : 'text-white/40 hover:text-white'}`}>Data Lab</button>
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
                mcpKey={mcpKey}
                setMcpKey={setMcpKey}
                onSave={savePreferences}
                isSaving={savingPrefs}
            />
        ) : activeTab === 'library' ? (
            <LibraryManager />
        ) : (
            <DataLab
                dateRange={dateRange} setDateRange={setDateRange}
                lastNCount={lastNCount} setLastNCount={setLastNCount}
                selectedStats={selectedStats} toggleStat={(s) => toggleSelection(selectedStats, setSelectedStats, s)}
                availableMuscles={getAllUniqueMuscles()}
                selectedMuscles={selectedMuscles} toggleMuscle={(m) => toggleSelection(selectedMuscles, setSelectedMuscles, m)}
                uniqueExercises={getAllUniqueExercises()}
                selectedExercises={selectedExercises} toggleExercise={(e) => toggleSelection(selectedExercises, setSelectedExercises, e)}
                onExport={handleExport}
                onExportMarkdown={handleExportMarkdown}
                onCopy={handleCopy}
                onCopyMarkdown={handleCopyMarkdown}
                exporting={exporting}
                copied={copied}
                copiedMarkdown={copiedMarkdown}
                activePresetName={activePresetName} setActivePresetName={setActivePresetName} onSavePreset={savePreset}
                presets={presets} onLoadPreset={loadPreset}
                onRemovePreset={(n) => {
                    const upd = presets.filter(pr => pr.name !== n);
                    setPresets(upd);
                    localStorage.setItem('zenith_export_presets', JSON.stringify(upd));
                }}
                exercisesMap={EXERCISES}
            />
        )}
      </AnimatePresence>
    </div>
  );
};

export default ExportView;
