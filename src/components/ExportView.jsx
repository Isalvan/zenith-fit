import React, { useState, useEffect } from 'react';
import { db, auth } from '../firebase';
import { collection, query, where, getDocs, orderBy, doc, getDoc, setDoc } from 'firebase/firestore';
import { Settings2 } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';

// UI Components
import { Badge } from './ui/Badge';
import { EXERCISES } from '../db/exercises';

// Modular Components
import UserProfileSettings from './settings/UserProfileSettings';
import DataLab from './settings/DataLab';
import LibraryManager from './settings/LibraryManager';
import { useToast } from './ui/Toast';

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
  const [selectedMuscles, setSelectedMuscles] = useState([...Object.keys(EXERCISES), 'OTROS']);
  const [selectedStats, setSelectedStats] = useState(['volumen_total', 'repeticiones_totales', 'rpe_promedio', 'frecuencia_semanal']);
  const [selectedExercises, setSelectedExercises] = useState([]);
  
  const [presets, setPresets] = useState([]);
  const [activePresetName, setActivePresetName] = useState('');
  const [weightEntries, setWeightEntries] = useState([]);

  useEffect(() => {
    const fetchData = async () => {
      if (!auth.currentUser) return;
      try {
        const settingsRef = doc(db, 'user_settings', auth.currentUser.uid);
        const settingsSnap = await getDoc(settingsRef);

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
        
        // Pre-map for fallback
        const exerciseToMuscleMap = {};
        Object.values(EXERCISES).flat().forEach(ex => exerciseToMuscleMap[ex.name.toUpperCase()] = ex.muscle);

        data.forEach(w => w.exercises?.forEach(ex => {
            uniqueEx.add(ex.name);
            const m = ex.muscle || ex.muscleGroup || exerciseToMuscleMap[ex.name.toUpperCase()] || 'OTROS';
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
    const now = new Date();
    let filtered = workouts.filter(w => {
        if (dateRange === '30d') return (now - w.createdAt) < 30 * 24 * 60 * 60 * 1000;
        if (dateRange === '90d') return (now - w.createdAt) < 90 * 24 * 60 * 60 * 1000;
        return true;
    });

    filtered.sort((a, b) => a.createdAt - b.createdAt);
    const firstWorkoutDate = filtered.length > 0 ? filtered[0].createdAt : now;
    
    const exerciseToMuscle = {};
    Object.values(EXERCISES).flat().forEach(ex => exerciseToMuscle[ex.name.toUpperCase()] = ex.muscle);

    let totalVolumeGlobal = 0;
    let totalRepsGlobal = 0;
    const prs_historicos = {};

    const sesiones_detalle = filtered.map(w => {
        const diffTime = Math.abs(w.createdAt - firstWorkoutDate);
        const diffDays = Math.floor(diffTime / (1000 * 60 * 60 * 24));
        const weekNum = Math.floor(diffDays / 7) + 1;
        const fechaIsoStr = w.createdAt.toISOString().split('T')[0];

        const exercises = w.exercises?.filter(ex => {
            const muscle = ex.muscle || ex.muscleGroup || exerciseToMuscle[ex.name.toUpperCase()] || 'OTROS';
            return selectedMuscles.includes(muscle) && selectedExercises.includes(ex.name);
        }) || [];

        let sessionVolume = 0;
        const ejercicios_procesados = exercises.map(ex => {
            const series_procesadas = ex.sets?.map(s => {
                const peso = Number(s.weight) || 0;
                const reps = Number(s.reps) || 0;
                const rpe = Number(s.rpe) || null;
                
                let rm_estimado = null;
                if (peso > 0 && reps > 0) {
                    let rir = 0;
                    if (rpe !== null && rpe >= 1 && rpe <= 10) rir = 10 - rpe;
                    const repeticiones_efectivas = reps + rir;
                    if (repeticiones_efectivas <= 30) rm_estimado = Math.round(peso * (36 / (37 - repeticiones_efectivas)));
                }

                if (!prs_historicos[ex.name]) prs_historicos[ex.name] = { peso_max_kg: 0, "1rm_max_kg": 0, ultima_vez: "" };
                if (peso > prs_historicos[ex.name].peso_max_kg) prs_historicos[ex.name].peso_max_kg = peso;
                if (rm_estimado > prs_historicos[ex.name]["1rm_max_kg"]) prs_historicos[ex.name]["1rm_max_kg"] = rm_estimado;
                prs_historicos[ex.name].ultima_vez = fechaIsoStr;

                sessionVolume += (peso * reps);
                totalRepsGlobal += reps;

                return { peso_kg: peso, repeticiones_completadas: reps, esfuerzo_rpe: rpe, "1rm_estimado_kg": rm_estimado };
            });

            return { nombre_ejercicio: ex.name, grupo_muscular: exerciseToMuscle[ex.name.toUpperCase()] || 'OTROS', series: series_procesadas };
        });

        totalVolumeGlobal += sessionVolume;
        return { id_sesion: w.id, fecha: fechaIsoStr, etiqueta_temporal: `Semana ${weekNum}`, mesociclo_relativo: weekNum, contexto: { duracion_minutos: w.duration || null, notas_atleta: w.notes || null, volumen_sesion_kg: sessionVolume }, ejercicios: ejercicios_procesados };
    }).filter(w => w.ejercicios.length > 0);

    const cutoffMs =
        dateRange === '30d' ? 30 * 86400000 :
        dateRange === '90d' ? 90 * 86400000 : null;
    const filteredWeights = weightEntries.filter(e => {
        if (!cutoffMs) return true;
        const [y, m, d] = (e.date || '').split('-').map(Number);
        if (!y) return false;
        return (now - new Date(y, m - 1, d)) < cutoffMs;
    }).map(e => ({ fecha: e.date, peso_kg: Number(e.weight) || null, nota: e.note || null }));

    const exportObject = {
        meta: { formato: "Zenith_AI_Context_V2", generado_el: new Date().toISOString(), filtros_aplicados: { rango: dateRange, musculos: selectedMuscles } },
        resumen_historico: { total_sesiones_analizadas: sesiones_detalle.length, fecha_inicio: sesiones_detalle.length > 0 ? sesiones_detalle[0].fecha : null, fecha_fin: sesiones_detalle.length > 0 ? sesiones_detalle[sesiones_detalle.length - 1].fecha : null, prs_historicos: prs_historicos },
        sesiones_detalle: sesiones_detalle,
        peso_corporal: {
            total_registros: filteredWeights.length,
            primer_registro: filteredWeights[0] || null,
            ultimo_registro: filteredWeights[filteredWeights.length - 1] || null,
            historial: filteredWeights,
        }
    };

    if (selectedStats.includes('volumen_total')) exportObject.resumen_historico.volumen_acumulado_kg = totalVolumeGlobal;
    if (selectedStats.includes('repeticiones_totales')) exportObject.resumen_historico.repeticiones_totales = totalRepsGlobal;
    
    return exportObject;
  };

  const generateMarkdownExport = () => {
    const exportObject = generateExportData();
    let md = `# ZenithFit - Reporte de Entrenamiento\n\n`;
    md += `Generado el: ${new Date(exportObject.meta.generado_el).toLocaleDateString()}\n`;
    md += `Sesiones analizadas: ${exportObject.resumen_historico.total_sesiones_analizadas}\n`;
    md += `Rango: ${exportObject.meta.filtros_aplicados.rango}\n\n`;

    if (exportObject.peso_corporal?.historial?.length) {
      md += `## Peso Corporal\n`;
      md += `Registros: ${exportObject.peso_corporal.total_registros}\n`;
      md += `Inicial: ${exportObject.peso_corporal.primer_registro?.peso_kg}kg (${exportObject.peso_corporal.primer_registro?.fecha})\n`;
      md += `Último: ${exportObject.peso_corporal.ultimo_registro?.peso_kg}kg (${exportObject.peso_corporal.ultimo_registro?.fecha})\n\n`;
      md += `| Fecha | Peso | Nota |\n`;
      md += `| :--- | :--- | :--- |\n`;
      exportObject.peso_corporal.historial.forEach(w => {
        md += `| ${w.fecha} | ${w.peso_kg}kg | ${w.nota || ''} |\n`;
      });
      md += `\n`;
    }

    md += `## Récords (PRs)\n`;
    md += `| Ejercicio | Peso Máx | 1RM Est. | Última Vez |\n`;
    md += `| :--- | :--- | :--- | :--- |\n`;
    Object.entries(exportObject.resumen_historico.prs_historicos).forEach(([name, pr]) => {
      md += `| ${name} | ${pr.peso_max_kg}kg | ${pr["1rm_max_kg"]}kg | ${pr.ultima_vez} |\n`;
    });
    md += `\n`;

    md += `## Detalle de Sesiones\n\n`;
    exportObject.sesiones_detalle.forEach(s => {
      md += `### ${s.fecha} - ${s.etiqueta_temporal}\n`;
      if (s.contexto.notas_atleta) md += `*Notas: ${s.contexto.notas_atleta}*\n`;
      md += `Volumen: ${s.contexto.volumen_sesion_kg}kg\n\n`;
      
      md += `| Ejercicio | Series (Peso x Reps @RPE) | 1RM Est. |\n`;
      md += `| :--- | :--- | :--- |\n`;
      s.ejercicios.forEach(ex => {
        const seriesStr = ex.series.map(ser => `${ser.peso_kg}x${ser.repeticiones_completadas}${ser.esfuerzo_rpe ? '@' + ser.esfuerzo_rpe : ''}`).join(', ');
        const max1RM = Math.max(...ex.series.map(ser => ser["1rm_estimado_kg"] || 0));
        md += `| ${ex.nombre_ejercicio} | ${seriesStr} | ${max1RM}kg |\n`;
      });
      md += `\n---\n\n`;
    });

    return md;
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
    const newPreset = { name: activePresetName, dateRange, selectedMuscles, selectedStats, selectedExercises };
    const updatedPresets = [...presets.filter(p => p.name !== activePresetName), newPreset];
    setPresets(updatedPresets);
    localStorage.setItem('zenith_export_presets', JSON.stringify(updatedPresets));
  };

  const loadPreset = (p) => {
    setDateRange(p.dateRange);
    setSelectedMuscles(p.selectedMuscles);
    setSelectedStats(p.selectedStats);
    setSelectedExercises(p.selectedExercises);
    setActivePresetName(p.name);
  };

  const getAllUniqueExercises = () => {
    const set = new Set();
    workouts.forEach(w => w.exercises?.forEach(ex => set.add(ex.name)));
    return Array.from(set).sort();
  };

  const getAllUniqueMuscles = () => {
    const set = new Set(Object.keys(EXERCISES));
    const exerciseToMuscleMap = {};
    Object.values(EXERCISES).flat().forEach(ex => exerciseToMuscleMap[ex.name.toUpperCase()] = ex.muscle);
    
    workouts.forEach(w => w.exercises?.forEach(ex => {
        const m = ex.muscle || ex.muscleGroup || exerciseToMuscleMap[ex.name.toUpperCase()] || 'OTROS';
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
