import React, { useState, useEffect } from 'react';
import { db, auth } from '../firebase';
import { collection, query, where, getDocs, orderBy, doc, getDoc, setDoc } from 'firebase/firestore';
import { Download, Save, Trash2, Calendar, Database, Filter, BrainCircuit, CheckSquare, Square, Copy, Check, Settings2, User } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { Card } from './ui/Card';
import { Button } from './ui/Button';
import { Badge } from './ui/Badge';
import { Input } from './ui/Input';
import { EXERCISES } from '../db/exercises';

const ExportView = () => {
  const [activeTab, setActiveTab] = useState('preferences'); // 'preferences' or 'export'
  const [workouts, setWorkouts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [exporting, setIsExporting] = useState(false);
  const [copied, setCopied] = useState(false);
  
  // Preferencias de Usuario
  const [weeklyTarget, setWeeklyTarget] = useState(4);
  const [savingPrefs, setSavingPrefs] = useState(false);

  // Filtros
  const [dateRange, setDateRange] = useState('all'); // all, 30d, 90d
  const [selectedMuscles, setSelectedMuscles] = useState(Object.keys(EXERCISES));
  const [selectedStats, setSelectedStats] = useState(['volumen_total', 'repeticiones_totales', 'rpe_promedio', 'frecuencia_semanal']);
  const [selectedExercises, setSelectedExercises] = useState([]);
  
  // Presets
  const [presets, setPresets] = useState([]);
  const [activePresetName, setActivePresetName] = useState('');

  // Extraer todos los ejercicios únicos del historial del usuario y cargar preferencias
  useEffect(() => {
    const fetchData = async () => {
      if (!auth.currentUser) return;
      try {
        // Cargar preferencias
        const settingsRef = doc(db, 'user_settings', auth.currentUser.uid);
        const settingsSnap = await getDoc(settingsRef);
        if (settingsSnap.exists()) {
            const data = settingsSnap.data();
            if (data.weeklyTarget) {
                setWeeklyTarget(data.weeklyTarget);
            } else if (data.monthlyTarget) {
                setWeeklyTarget(Math.max(1, Math.round(data.monthlyTarget / 4))); // Migración temporal
            }
        }

        // Cargar Workouts
        const q = query(
          collection(db, 'workouts'),
          where('userId', '==', auth.currentUser.uid),
          orderBy('createdAt', 'desc')
        );
        const querySnapshot = await getDocs(q);
        const data = querySnapshot.docs.map(document => ({
          id: document.id,
          ...document.data(),
          createdAt: document.data().createdAt?.toDate() || new Date()
        }));
        setWorkouts(data);
        
        // Inicializar ejercicios seleccionados con todos los que existen
        const uniqueEx = new Set();
        data.forEach(w => w.exercises?.forEach(ex => uniqueEx.add(ex.name)));
        setSelectedExercises(Array.from(uniqueEx));
        
        // Cargar presets de localStorage
        const savedPresets = JSON.parse(localStorage.getItem('zenith_export_presets') || '[]');
        setPresets(savedPresets);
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
              updatedAt: new Date()
          }, { merge: true });
          alert('Preferencias guardadas. Los cambios se reflejarán en el Dashboard.');
      } catch (e) {
          console.error(e);
          alert('Error al guardar preferencias');
      } finally {
          setSavingPrefs(false);
      }
  };

  const toggleSelection = (list, setList, item) => {
    if (list.includes(item)) {
      setList(list.filter(i => i !== item));
    } else {
      setList([...list, item]);
    }
  };

  const generateExportData = () => {
    // 1. Filtrar entrenamientos
    const now = new Date();
    let filtered = workouts.filter(w => {
        // Filtro de fecha
        if (dateRange === '30d') return (now - w.createdAt) < 30 * 24 * 60 * 60 * 1000;
        if (dateRange === '90d') return (now - w.createdAt) < 90 * 24 * 60 * 60 * 1000;
        return true;
    });

    // Ordenar de más antiguo a más reciente para calcular semanas relativas
    filtered.sort((a, b) => a.createdAt - b.createdAt);
    
    const firstWorkoutDate = filtered.length > 0 ? filtered[0].createdAt : now;

    // 2. Mapeo de ejercicios
    const exerciseToMuscle = {};
    Object.values(EXERCISES).flat().forEach(ex => exerciseToMuscle[ex.name.toUpperCase()] = ex.muscle);

    let totalVolumeGlobal = 0;
    let totalRepsGlobal = 0;
    const prs_historicos = {};

    // 3. Construir sesiones detalladas
    const sesiones_detalle = filtered.map(w => {
        // Calcular semana relativa (1, 2, 3...)
        const diffTime = Math.abs(w.createdAt - firstWorkoutDate);
        const diffDays = Math.floor(diffTime / (1000 * 60 * 60 * 24));
        const weekNum = Math.floor(diffDays / 7) + 1;
        const fechaIsoStr = w.createdAt.toISOString().split('T')[0]; // YYYY-MM-DD

        const exercises = w.exercises?.filter(ex => {
            const muscle = exerciseToMuscle[ex.name.toUpperCase()] || 'OTROS';
            return selectedMuscles.includes(muscle) && selectedExercises.includes(ex.name);
        }) || [];

        let sessionVolume = 0;

        const ejercicios_procesados = exercises.map(ex => {
            const series_procesadas = ex.sets?.map(s => {
                const peso = Number(s.weight) || 0;
                const reps = Number(s.reps) || 0;
                const rpe = Number(s.rpe) || null;
                
                // Cálculo de 1RM Estimado (Fórmula de Brzycki Ajustada por RPE)
                let rm_estimado = null;
                if (peso > 0 && reps > 0) {
                    let rir = 0;
                    if (rpe !== null && rpe >= 1 && rpe <= 10) {
                        rir = 10 - rpe;
                    }
                    const repeticiones_efectivas = reps + rir;
                    
                    if (repeticiones_efectivas <= 30) {
                        rm_estimado = Math.round(peso * (36 / (37 - repeticiones_efectivas)));
                    }
                }

                // Trackeo de PRs y Resumen de Ejercicio
                if (!prs_historicos[ex.name]) {
                    prs_historicos[ex.name] = { peso_max_kg: 0, "1rm_max_kg": 0, ultima_vez: "" };
                }
                if (peso > prs_historicos[ex.name].peso_max_kg) prs_historicos[ex.name].peso_max_kg = peso;
                if (rm_estimado > prs_historicos[ex.name]["1rm_max_kg"]) prs_historicos[ex.name]["1rm_max_kg"] = rm_estimado;
                prs_historicos[ex.name].ultima_vez = fechaIsoStr;

                sessionVolume += (peso * reps);
                totalRepsGlobal += reps;

                return {
                    peso_kg: peso,
                    repeticiones_completadas: reps,
                    esfuerzo_rpe: rpe,
                    "1rm_estimado_kg": rm_estimado
                };
            });

            return {
                nombre_ejercicio: ex.name,
                grupo_muscular: exerciseToMuscle[ex.name.toUpperCase()] || 'OTROS',
                series: series_procesadas
            };
        });

        totalVolumeGlobal += sessionVolume;

        return {
            id_sesion: w.id,
            fecha: fechaIsoStr,
            etiqueta_temporal: `Semana ${weekNum}`,
            mesociclo_relativo: weekNum,
            contexto: {
                duracion_minutos: w.duration || null,
                notas_atleta: w.notes || null,
                volumen_sesion_kg: sessionVolume
            },
            ejercicios: ejercicios_procesados
        };
    }).filter(w => w.ejercicios.length > 0);

    // 4. Construir estructura final para LLM
    const exportObject = {
        meta: {
            formato: "Zenith_AI_Context_V2",
            generado_el: new Date().toISOString(),
            filtros_aplicados: {
                rango: dateRange,
                musculos: selectedMuscles
            }
        },
        resumen_historico: {
            total_sesiones_analizadas: sesiones_detalle.length,
            fecha_inicio: sesiones_detalle.length > 0 ? sesiones_detalle[0].fecha : null,
            fecha_fin: sesiones_detalle.length > 0 ? sesiones_detalle[sesiones_detalle.length - 1].fecha : null,
            prs_historicos: prs_historicos
        },
        sesiones_detalle: sesiones_detalle
    };

    if (selectedStats.includes('volumen_total')) {
        exportObject.resumen_historico.volumen_acumulado_kg = totalVolumeGlobal;
    }
    if (selectedStats.includes('repeticiones_totales')) {
        exportObject.resumen_historico.repeticiones_totales = totalRepsGlobal;
    }
    
    return exportObject;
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
        console.error("Failed to copy", err);
    } finally {
        setIsExporting(false);
    }
  };

  const savePreset = () => {
    if (!activePresetName) return alert("Ponle un nombre al preset");
    const newPreset = {
        name: activePresetName,
        dateRange,
        selectedMuscles,
        selectedStats,
        selectedExercises
    };
    const updatedPresets = [...presets.filter(p => p.name !== activePresetName), newPreset];
    setPresets(updatedPresets);
    localStorage.setItem('zenith_export_presets', JSON.stringify(updatedPresets));
    alert("Preset guardado correctamente");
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
    return Array.from(set);
  };

  return (
    <div className="max-w-[1200px] mx-auto px-4 md:px-[5%] py-8 md:py-16 select-none">
      <motion.div 
        initial={{ opacity: 0, y: 10 }} 
        animate={{ opacity: 1, y: 0 }} 
        className="mb-8 md:mb-12 text-center md:text-left"
      >
        <div className="flex items-center justify-center md:justify-start gap-2 mb-4">
            <Settings2 size={14} className="text-accent" />
            <Badge variant="muted" className="text-[0.55rem] md:text-xs tracking-[0.2em] font-black uppercase">System Preferences</Badge>
        </div>
        <h1 className="text-4xl md:text-8xl font-display font-black leading-[0.85] tracking-tighter bg-zenith-gradient bg-clip-text text-transparent uppercase py-1">
          CONTROL<br/>CENTER.
        </h1>
      </motion.div>

      {/* Navegación de Pestañas */}
      <div className="flex bg-white/5 p-1.5 rounded-2xl mb-8 md:mb-12 max-w-sm mx-auto md:mx-0">
        <button
            onClick={() => setActiveTab('preferences')}
            className={`flex-1 py-3 text-[0.65rem] md:text-xs font-black uppercase tracking-widest rounded-xl transition-all ${activeTab === 'preferences' ? 'bg-accent text-black shadow-[0_0_20px_rgba(var(--accent-rgb),0.3)]' : 'text-white/40 hover:text-white'}`}
        >
            Atleta
        </button>
        <button
            onClick={() => setActiveTab('export')}
            className={`flex-1 py-3 text-[0.65rem] md:text-xs font-black uppercase tracking-widest rounded-xl transition-all ${activeTab === 'export' ? 'bg-accent text-black shadow-[0_0_20px_rgba(var(--accent-rgb),0.3)]' : 'text-white/40 hover:text-white'}`}
        >
            Data Lab
        </button>
      </div>

      <AnimatePresence mode="wait">
        {activeTab === 'preferences' ? (
            <motion.div 
                key="preferences"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                className="max-w-xl"
            >
                <Card className="p-6 md:p-10 rounded-3xl md:rounded-[2.5rem] border-white/5 bg-white/[0.01]">
                    <div className="flex items-center gap-4 mb-8">
                        <div className="p-2 bg-accent/10 rounded-xl">
                            <User size={18} className="text-accent" />
                        </div>
                        <h2 className="text-sm md:text-lg font-black tracking-[0.2em] uppercase text-white/60">Perfil de Entrenamiento</h2>
                    </div>
                    
                    <div className="space-y-8">
                        <div className="space-y-4">
                            <label className="text-[0.65rem] font-black text-white/30 uppercase tracking-[0.2em] block">
                                Objetivo Semanal de Sesiones
                            </label>
                            <p className="text-xs text-white/40 mb-2">Define tu meta de adherencia por semana (ej: 4). El dashboard usará este valor para calcular tu progreso en el microciclo actual.</p>
                            <Input 
                                type="number" 
                                inputMode="numeric"
                                value={weeklyTarget} 
                                onChange={(e) => setWeeklyTarget(e.target.value)}
                                className="text-xl md:text-2xl font-black h-16 bg-white/[0.02] border-white/10 focus:border-accent"
                            />
                        </div>

                        <Button 
                            onClick={savePreferences}
                            disabled={savingPrefs}
                            className="w-full py-5 md:py-6 font-black uppercase tracking-widest bg-accent text-black shadow-[0_10px_30px_rgba(var(--accent-rgb),0.2)]"
                            icon={Save}
                        >
                            {savingPrefs ? 'Guardando...' : 'Aplicar Ajustes'}
                        </Button>
                    </div>
                </Card>
            </motion.div>
        ) : (
            <motion.div 
                key="export"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                className="grid grid-cols-1 lg:grid-cols-3 gap-6 md:gap-12 pb-24 md:pb-0"
            >
                {/* Panel de Configuración de Exportación */}
                <div className="lg:col-span-2 space-y-6 md:space-y-10">
                    {/* Rango de Fechas */}
                    <Card className="p-6 md:p-10 rounded-3xl md:rounded-[2.5rem] border-white/5 bg-white/[0.01]">
                        <div className="flex items-center gap-4 mb-8">
                            <div className="p-2 bg-accent/10 rounded-xl">
                                <Calendar size={18} className="text-accent" />
                            </div>
                            <h2 className="text-sm md:text-lg font-black tracking-[0.2em] uppercase text-white/60">Temporalidad</h2>
                        </div>
                        <div className="flex flex-col md:flex-row gap-3">
                            {['all', '30d', '90d'].map(r => (
                                <button 
                                    key={r}
                                    onClick={() => setDateRange(r)}
                                    className={`flex-1 py-4 md:py-3 rounded-2xl border transition-all text-[0.65rem] md:text-[0.7rem] font-black uppercase tracking-[0.2em] cursor-pointer active:scale-95 ${dateRange === r ? 'bg-accent text-black border-accent shadow-[0_10px_30px_rgba(var(--accent-rgb),0.3)]' : 'bg-white/5 border-white/10 text-white/30 hover:bg-white/10'}`}
                                >
                                    {r === 'all' ? 'Todo el tiempo' : r === '30d' ? 'Últimos 30 días' : 'Últimos 90 días'}
                                </button>
                            ))}
                        </div>
                    </Card>

                    {/* Checkboxes de Estadísticas */}
                    <Card className="p-6 md:p-10 rounded-3xl md:rounded-[2.5rem] border-white/5 bg-white/[0.01]">
                        <div className="flex items-center gap-4 mb-8">
                            <div className="p-2 bg-accent/10 rounded-xl">
                                <Database size={18} className="text-accent" />
                            </div>
                            <h2 className="text-sm md:text-lg font-black tracking-[0.2em] uppercase text-white/60">Datos Globales</h2>
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                            {['volumen_total', 'repeticiones_totales', 'rpe_promedio', 'frecuencia_semanal'].map(stat => (
                                <div 
                                    key={stat} 
                                    onClick={() => toggleSelection(selectedStats, setSelectedStats, stat)}
                                    className={`flex items-center justify-between p-4 md:p-5 rounded-2xl cursor-pointer transition-all border active:scale-[0.98] ${selectedStats.includes(stat) ? 'bg-accent/5 border-accent/20 text-white' : 'bg-white/[0.02] border-white/5 text-white/30'}`}
                                >
                                    <div className="flex items-center gap-4">
                                        {selectedStats.includes(stat) ? <CheckSquare size={18} className="text-accent" /> : <Square size={18} className="text-white/10" />}
                                        <span className="text-[0.65rem] md:text-xs font-black uppercase tracking-widest">{stat.replace('_', ' ')}</span>
                                    </div>
                                </div>
                            ))}
                        </div>
                    </Card>

            {/* Grupos Musculares */}
            <Card className="p-6 md:p-10 rounded-3xl md:rounded-[2.5rem] border-white/5 bg-white/[0.01]">
                <div className="flex items-center gap-4 mb-8">
                    <div className="p-2 bg-accent/10 rounded-xl">
                        <Filter size={18} className="text-accent" />
                    </div>
                    <h2 className="text-sm md:text-lg font-black tracking-[0.2em] uppercase text-white/60">Filtro por Músculo</h2>
                </div>
                <div className="flex flex-wrap gap-2 md:gap-3">
                    {Object.keys(EXERCISES).map(muscle => (
                        <button 
                            key={muscle}
                            onClick={() => toggleSelection(selectedMuscles, setSelectedMuscles, muscle)}
                            className={`px-5 py-3 md:px-6 md:py-2 rounded-xl md:rounded-full border transition-all text-[0.6rem] md:text-[0.65rem] font-black uppercase tracking-[0.2em] cursor-pointer active:scale-95 ${selectedMuscles.includes(muscle) ? 'bg-accent text-black border-accent shadow-[0_10px_25px_rgba(var(--accent-rgb),0.3)]' : 'bg-white/5 border-white/10 text-white/30'}`}
                        >
                            {muscle}
                        </button>
                    ))}
                </div>
            </Card>

            {/* Ejercicios Individuales */}
            <Card className="p-6 md:p-10 rounded-3xl md:rounded-[2.5rem] border-white/5 bg-white/[0.01]">
                <div className="flex items-center gap-4 mb-8">
                    <div className="p-2 bg-accent/10 rounded-xl">
                        <CheckSquare size={18} className="text-accent" />
                    </div>
                    <h2 className="text-sm md:text-lg font-black tracking-[0.2em] uppercase text-white/60">Ejercicios</h2>
                </div>
                <div className="max-h-[350px] overflow-y-auto pr-2 space-y-2 custom-scrollbar">
                    {getAllUniqueExercises().map(ex => (
                        <div 
                            key={ex} 
                            onClick={() => toggleSelection(selectedExercises, setSelectedExercises, ex)}
                            className={`flex items-center justify-between p-4 md:p-5 rounded-2xl cursor-pointer transition-all border active:scale-[0.98] ${selectedExercises.includes(ex) ? 'bg-accent/5 border-accent/20 text-white' : 'bg-white/[0.02] border-white/5 text-white/30'}`}
                        >
                            <div className="flex items-center gap-4">
                                {selectedExercises.includes(ex) ? <CheckSquare size={18} className="text-accent" /> : <Square size={18} className="text-white/10" />}
                                <span className="text-[0.65rem] md:text-xs font-black uppercase tracking-widest leading-tight pr-4">{ex}</span>
                            </div>
                        </div>
                    ))}
                </div>
            </Card>
        </div>

        {/* Panel de Acción y Presets */}
        <div className="space-y-6 md:space-y-10">
            <Card className="p-8 md:p-12 bg-accent/[0.03] border-accent/20 relative overflow-hidden rounded-[2.5rem] md:rounded-[3rem] shadow-[0_20px_60px_rgba(0,0,0,0.5)]">
                <div className="relative z-10">
                    <div className="p-4 bg-accent/10 rounded-3xl w-fit mb-8 shadow-[0_0_30px_rgba(var(--accent-rgb),0.2)]">
                        <BrainCircuit size={48} className="text-accent" />
                    </div>
                    <h2 className="text-3xl md:text-4xl font-display font-black mb-4 uppercase italic leading-none">Neural Ready</h2>
                    <p className="text-white/40 text-sm md:text-base mb-10 leading-relaxed font-medium">Dataset optimizado para modelos de lenguaje. Análisis predictivo desbloqueado.</p>
                    <div className="flex flex-col gap-4">
                        <Button 
                            onClick={handleExport} 
                            disabled={exporting || selectedExercises.length === 0}
                            className="w-full py-5 md:py-6 text-[0.7rem] md:text-sm font-black uppercase tracking-widest bg-accent text-black shadow-[0_15px_40px_rgba(var(--accent-rgb),0.4)]"
                            icon={Download}
                        >
                            {exporting ? 'Procesando...' : 'Descargar Archivo'}
                        </Button>
                        <Button 
                            variant="secondary"
                            onClick={handleCopy} 
                            disabled={exporting || selectedExercises.length === 0}
                            className="w-full py-5 md:py-6 text-[0.7rem] md:text-sm font-black uppercase tracking-widest border-white/10 text-white hover:border-accent/40"
                            icon={copied ? Check : Copy}
                        >
                            {copied ? '¡Copiado al portapapeles!' : 'Copiar JSON'}
                        </Button>
                    </div>
                </div>
                <div className="absolute -bottom-16 -right-16 opacity-[0.03] rotate-12 scale-150 pointer-events-none">
                    <BrainCircuit size={300} />
                </div>
            </Card>

            <Card className="p-6 md:p-10 rounded-3xl md:rounded-[2.5rem] border-white/5 bg-white/[0.01]">
                <h3 className="text-[0.65rem] font-black text-white/20 mb-8 tracking-[0.4em] uppercase text-center italic">Presets</h3>
                <div className="space-y-6">
                    <div className="flex flex-col gap-3">
                        <input 
                            type="text" 
                            placeholder="NOMBRE DEL PRESET..." 
                            value={activePresetName}
                            onChange={(e) => setActivePresetName(e.target.value)}
                            className="w-full bg-white/[0.03] border border-white/10 p-4 md:p-4 rounded-2xl text-[0.65rem] md:text-xs font-black uppercase tracking-widest outline-none focus:border-accent transition-all placeholder:text-white/10"
                        />
                        <Button 
                            onClick={savePreset}
                            className="w-full py-4 text-[0.65rem] font-black bg-white/5 text-white/60 border-white/10 hover:bg-accent hover:text-black transition-all"
                            icon={Save}
                        >
                            Guardar Configuración
                        </Button>
                    </div>
                    
                    <div className="space-y-3 mt-8">
                        {presets.map(p => (
                            <div key={p.name} className="flex items-center justify-between p-4 bg-white/[0.02] rounded-2xl border border-white/5 group active:bg-accent/10 transition-colors">
                                <span className="text-[0.65rem] font-black text-white/40 uppercase tracking-[0.15em] cursor-pointer hover:text-accent" onClick={() => loadPreset(p)}>{p.name}</span>
                                <button 
                                    onClick={() => {
                                        const upd = presets.filter(pr => pr.name !== p.name);
                                        setPresets(upd);
                                        localStorage.setItem('zenith_export_presets', JSON.stringify(upd));
                                    }}
                                    className="p-2 text-red-500/20 hover:text-red-500 transition-all cursor-pointer"
                                >
                                    <Trash2 size={16} />
                                </button>
                            </div>
                        ))}
                        {presets.length === 0 && <p className="text-[0.6rem] text-white/10 text-center uppercase tracking-[0.3em] py-8 italic font-bold">No hay presets activos</p>}
                    </div>
                </div>
            </Card>
        </div>
      </motion.div>
      )}
      </AnimatePresence>
    </div>
  );
};

export default ExportView;
