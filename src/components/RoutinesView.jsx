import React, { useState, useEffect, useMemo } from 'react';
import { toSentenceCase } from '../utils/formatText';
import { collection, query, where, limit, onSnapshot, addDoc, deleteDoc, doc, updateDoc, getDocs, runTransaction, serverTimestamp } from 'firebase/firestore';
import { db, auth } from '../firebase';
import { Card } from './ui/Card';
import { Button } from './ui/Button';
import { Badge } from './ui/Badge';
import { ClipboardList, Plus, Play, Trash2, Dumbbell, Edit2, CalendarDays, FileJson, Copy, UploadCloud, Download, BookOpen, RotateCw, MoreHorizontal } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { EXERCISES as STATIC_EXERCISES } from '../db/exercises';
import { useToast } from './ui/Toast';
import { useConfirm } from './ui/ConfirmDialog';
import { normalizeWeeklyPlan, getCurrentCycleWeek } from '../utils/routineUtils';
import { BASELINE_MONDAY, baselineWeeklyPlan, currentWeeklyPlan, decideWeeklyPlanChange, pendingPlanNotice } from '../utils/weeklyPlanVersions';
import { toMadridDateId } from '../utils/dateUtils';
import { resolveExercise, canonicalizeExerciseSnapshot, deduplicateCustomExercises, normalizeExerciseString } from '../utils/exerciseResolution';
import { validateAndSanitizeRoutinesList, sanitizeString } from '../utils/sanitizer';
import { useWorkouts } from '../context/WorkoutsContext';
import { buildRoutineDurations } from '../utils/routineDuration';

const DAYS_OF_WEEK = [
  { id: 1, label: 'Lunes', short: 'L' },
  { id: 2, label: 'Martes', short: 'M' },
  { id: 3, label: 'Miércoles', short: 'X' },
  { id: 4, label: 'Jueves', short: 'J' },
  { id: 5, label: 'Viernes', short: 'V' },
  { id: 6, label: 'Sábado', short: 'S' },
  { id: 0, label: 'Domingo', short: 'D' }
];

const EXAMPLE_ROUTINE = [
  {
    "name": "EJEMPLO: PUSH DAY (CON ALTERNATIVAS)",
    "exercises": [
      {
        "name": "PRESS DE BANCA",
        "muscle": "PECHO",
        "type": "BARRA",
        "mainName": "PRESS DE BANCA",
        "mainMuscle": "PECHO",
        "mainType": "BARRA",
        "alternatives": [
          { "name": "PRESS INCLINADO MANCUERNAS", "muscle": "PECHO", "type": "MANCUERNA" },
          { "name": "PRESS PECHO MÁQUINA", "muscle": "PECHO", "type": "MÁQUINA" }
        ],
        "sets": [
          { "setType": "W", "rpe": "5" },
          { "setType": "R", "rpe": "8" },
          { "setType": "F", "rpe": "10" }
        ]
      },
      {
        "name": "PRESS MILITAR",
        "muscle": "HOMBROS",
        "type": "BARRA",
        "mainName": "PRESS MILITAR",
        "mainMuscle": "HOMBROS",
        "mainType": "BARRA",
        "alternatives": [
          { "name": "PRESS MILITAR MANCUERNAS", "muscle": "HOMBROS", "type": "MANCUERNA" }
        ],
        "sets": [
          { "setType": "R", "rpe": "8" },
          { "setType": "R", "rpe": "8" }
        ]
      }
    ]
  }
];

const JsonImportExportModal = ({ isOpen, onClose, routines, onImport, onReplaceExercises, initialTargetRoutineId }) => {
  const toast = useToast();
  const [jsonInput, setJsonInput] = useState('');
  const [error, setError] = useState('');
  const [importMode, setImportMode] = useState('new'); // 'new', 'replace'
  const [selectedRoutineId, setSelectedRoutineId] = useState('');

  useEffect(() => {
    if (initialTargetRoutineId) {
      setImportMode('replace');
      setSelectedRoutineId(initialTargetRoutineId);
    } else if (routines && routines.length > 0) {
      setSelectedRoutineId(routines[0].id);
    }
  }, [initialTargetRoutineId, routines, isOpen]);

  if (!isOpen) return null;

  const handleExport = () => {
    // Solo exportamos los campos relevantes (name, exercises)
    const exportData = routines.map(r => ({
      name: r.name,
      exercises: r.exercises || []
    }));
    setJsonInput(JSON.stringify(exportData, null, 2));
    setError('');
  };

  const handleExample = () => {
    setJsonInput(JSON.stringify(EXAMPLE_ROUTINE, null, 2));
    setError('');
  };

  const handleDictionary = async () => {
    try {
      const qCustom = query(collection(db, 'custom_exercises'), where('userId', '==', auth.currentUser.uid));
      const snap = await getDocs(qCustom);
      const customEx = snap.docs.map(d => {
        const data = d.data();
        return { ...data, docId: d.id, exerciseId: data.exerciseId || data.id || d.id };
      });

      const staticExList = Object.values(STATIC_EXERCISES).flat().map(ex => ({
        exerciseId: ex.exerciseId,
        name: ex.name,
        muscle: ex.muscle,
        type: ex.type
      }));

      const uniqueCustom = deduplicateCustomExercises(customEx);
      const customExList = uniqueCustom.map(ex => ({
        ...(ex.exerciseId ? { exerciseId: ex.exerciseId } : {}),
        name: ex.name,
        muscle: ex.muscle,
        type: ex.type,
        isCustom: true
      }));

      const fullDictionary = [...staticExList, ...customExList];
      setJsonInput(JSON.stringify(fullDictionary, null, 2));
      setError('');
    } catch (err) {
      console.error(err);
      setError('Error cargando el diccionario de ejercicios.');
    }
  };

  const handleImport = async () => {
    setError('');
    try {
      const parsed = JSON.parse(jsonInput);
      if (importMode === 'replace') {
        if (!selectedRoutineId) {
          throw new Error("Selecciona una rutina para reemplazar sus ejercicios.");
        }
        await onReplaceExercises(selectedRoutineId, parsed);
      } else {
        if (!Array.isArray(parsed)) {
          throw new Error("El JSON debe ser una lista/array de rutinas.");
        }
        await onImport(parsed);
      }
      onClose();
      setJsonInput('');
    } catch (err) {
      setError(err.message);
    }
  };

  const copyToClipboard = async () => {
    try {
      await navigator.clipboard.writeText(jsonInput);
      toast("Copiado al portapapeles", 'success');
    } catch (e) {
      console.error(e);
    }
  };

  const targetRoutineObj = routines.find(r => r.id === selectedRoutineId);

  return (
    <div className="fixed inset-0 z-[200] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
      <Card className="w-full max-w-2xl bg-black border-accent/30 p-6 max-h-[90vh] flex flex-col">
        <div className="flex justify-between items-center mb-4">
          <h2 className="text-xl font-display font-semibold text-white">Importar / Exportar JSON</h2>
          <button onClick={onClose} className="text-ink-2 hover:text-white p-2">✕</button>
        </div>

        {/* Mode Switcher */}
        <div className="flex gap-2 mb-4 bg-surface-2 p-1 rounded-xl">
          <button
            onClick={() => setImportMode('new')}
            className={`flex-1 py-2 px-3 rounded-lg text-xs font-semibold transition-all cursor-pointer ${importMode === 'new' ? 'bg-accent text-black' : 'text-ink-2 hover:text-white'}`}
          >
            Crear Nuevas Rutinas
          </button>
          <button
            onClick={() => setImportMode('replace')}
            className={`flex-1 py-2 px-3 rounded-lg text-xs font-semibold transition-all cursor-pointer ${importMode === 'replace' ? 'bg-accent text-black' : 'text-ink-2 hover:text-white'}`}
          >
            Reemplazar Ejercicios de Rutina
          </button>
        </div>

        {/* Routine Selector for Replace Mode */}
        {importMode === 'replace' && (
          <div className="mb-4 p-3 rounded-xl bg-accent/10 border border-accent/20">
            <label className="text-xs font-semibold text-accent block mb-1.5">
              Rutina a actualizar
            </label>
            <select
              value={selectedRoutineId}
              onChange={(e) => setSelectedRoutineId(e.target.value)}
              className="w-full p-2.5 bg-black border border-accent/30 rounded-xl text-white font-bold text-xs outline-none focus:border-accent"
            >
              {routines.map(r => (
                <option key={r.id} value={r.id} className="bg-black text-white">
                  {r.name} ({r.exercises?.length || 0} Ejercicios)
                </option>
              ))}
            </select>
            <p className="text-xs text-white/60 font-bold mt-2">
              Se actualizarán únicamente los ejercicios de <span className="text-accent">{targetRoutineObj?.name || 'esta rutina'}</span>. El nombre, su día en el plan semanal y sus metadatos se mantendrán intactos.
            </p>
          </div>
        )}
        
        <div className="flex gap-2 mb-4 overflow-x-auto pb-2 custom-scrollbar">
          <Button variant="secondary" onClick={handleExport} icon={Download} className="text-xs flex-shrink-0">Mis Rutinas</Button>
          <Button variant="secondary" onClick={handleExample} icon={FileJson} className="text-xs flex-shrink-0">Ver Ejemplo</Button>
          <Button variant="secondary" onClick={handleDictionary} icon={BookOpen} className="text-xs flex-shrink-0 text-accent/80 border-accent/20">Diccionario Ejercicios</Button>
          <Button variant="secondary" onClick={copyToClipboard} icon={Copy} className="text-xs flex-shrink-0 ml-auto">Copiar</Button>
        </div>

        <textarea
          className="flex-1 w-full bg-surface-2 border border-line rounded-xl p-4 text-white font-mono text-sm focus:outline-none focus:border-accent resize-none min-h-[220px]"
          value={jsonInput}
          onChange={(e) => setJsonInput(e.target.value)}
          placeholder={importMode === 'replace' ? "Pega aquí el JSON de ejercicios o rutina a importar en esta plantilla..." : "Pega aquí tu JSON de rutinas..."}
        />
        
        {error && <p className="text-red-500 text-xs mt-2 font-bold">{error}</p>}

        <div className="mt-4 flex gap-3">
          <Button onClick={handleImport} className="flex-1 bg-accent text-black font-semibold " icon={UploadCloud}>
            {importMode === 'replace' ? `Reemplazar Ejercicios en "${targetRoutineObj?.name || 'Rutina'}"` : 'Importar Rutinas'}
          </Button>
          <Button onClick={onClose} variant="ghost" className=" text-xs font-semibold text-ink-2">Cancelar</Button>
        </div>
      </Card>
    </div>
  );
};

export const WeeklyPlanner = ({ routines }) => {
  const toast = useToast();
  const confirm = useConfirm();
  const [planData, setPlanData] = useState(normalizeWeeklyPlan(null));
  const [activePlan, setActivePlan] = useState(normalizeWeeklyPlan(null));
  const [pendingPlan, setPendingPlan] = useState(null);
  const [selectedWeekTab, setSelectedWeekTab] = useState(0);
  const [editingDay, setEditingDay] = useState(null);
  const [templates, setTemplates] = useState([]);
  const [isSavingTemplate, setIsSavingTemplate] = useState(false);
  const [newTemplateName, setNewTemplateName] = useState('');
  const [showCustomWeeksInput, setShowCustomWeeksInput] = useState(false);
  const [customWeeksVal, setCustomWeeksVal] = useState('');

  useEffect(() => {
    if (!auth.currentUser) return;
    
    // Fetch active plan
    const unsubPlan = onSnapshot(doc(db, 'weekly_plans', auth.currentUser.uid), (snapshot) => {
      if (snapshot.exists()) {
        const data = snapshot.data();
        const due = data.pendingPlan?.effectiveFrom <= toMadridDateId(new Date());
        setActivePlan(currentWeeklyPlan(data));
        setPendingPlan(due ? null : data.pendingPlan || null);
        setPlanData(due ? currentWeeklyPlan(data) : normalizeWeeklyPlan(data.pendingPlan?.plan || data));
        if (due) {
          runTransaction(db, async transaction => {
            const fresh = await transaction.get(snapshot.ref);
            const value = fresh.data();
            if (value?.pendingPlan?.effectiveFrom <= toMadridDateId(new Date())) {
              transaction.set(snapshot.ref, { ...currentWeeklyPlan(value), updatedAt: serverTimestamp() });
            }
          }).catch(() => toast('Error al activar los cambios pendientes', 'error'));
        }
      }
    });

    // Fetch templates
    const qTemplates = query(collection(db, 'weekly_templates'), where('userId', '==', auth.currentUser.uid));
    const unsubTemplates = onSnapshot(qTemplates, (snap) => {
      setTemplates(snap.docs.map(d => ({ id: d.id, ...d.data() })));
    });

    return () => { unsubPlan(); unsubTemplates(); };
  }, [toast]);

  const activeWeekIndex = getCurrentCycleWeek(activePlan, new Date());

  const savePlanToFirestore = async (newPlan) => {
    if (!auth.currentUser) return false;
    const planRef = doc(db, 'weekly_plans', auth.currentUser.uid);
    try {
      await runTransaction(db, async transaction => {
        const snapshot = await transaction.get(planRef);
        const baselineRef = doc(planRef, 'versions', BASELINE_MONDAY);
        const baseline = await transaction.get(baselineRef);
        const history = baseline.exists() ? null : await getDocs(query(collection(planRef, 'versions'), limit(1)));
        const data = snapshot.data();
        const decision = decideWeeklyPlanChange(data, newPlan);
        if (!baseline.exists() && history.empty) transaction.set(baselineRef, { ...baselineWeeklyPlan(data), createdAt: serverTimestamp() });
        const oldPending = data?.pendingPlan;
        if (oldPending && oldPending.effectiveFrom > toMadridDateId(new Date()) && oldPending.effectiveFrom !== decision.effectiveFrom) {
          transaction.delete(doc(planRef, 'versions', oldPending.effectiveFrom));
        }
        transaction.set(planRef, { ...decision.document, updatedAt: serverTimestamp() });
        transaction.set(doc(planRef, 'versions', decision.effectiveFrom), { ...decision.plan, createdAt: serverTimestamp() });
      });
      return true;
    } catch (err) {
      console.error("Error saving weekly plan:", err);
      toast("Error al guardar planificación", "error");
      return false;
    }
  };

  // Guarda el plan; si falla, devuelve el estado local al anterior y avisa con false.
  const commitPlan = async (updatedPlan, previousPlan) => {
    setPlanData(updatedPlan);
    const saved = await savePlanToFirestore(updatedPlan);
    if (!saved) setPlanData(previousPlan);
    return saved;
  };

  const updateWeeksCount = async (count) => {
    const num = Math.max(1, Math.min(12, Number(count) || 1));
    const newWeeks = { ...planData.weeks };
    for (let i = 0; i < num; i++) {
      if (!newWeeks[i]) {
        newWeeks[i] = { 0: null, 1: null, 2: null, 3: null, 4: null, 5: null, 6: null };
      }
    }
    const updated = {
      ...planData,
      weeksCount: num,
      weeks: newWeeks
    };
    const previousTab = selectedWeekTab;
    if (selectedWeekTab >= num) {
      setSelectedWeekTab(0);
    }
    if (!(await commitPlan(updated, planData))) {
      setSelectedWeekTab(previousTab);
      return;
    }
    toast(`Plan cambiado a ${num} semana(s)`, "success");
  };

  const assignRoutineToDay = async (dayId, routineId) => {
    const weekIdx = selectedWeekTab;
    const currentWeekSchedule = planData.weeks[weekIdx] || { 0: null, 1: null, 2: null, 3: null, 4: null, 5: null, 6: null };
    const updatedWeek = { ...currentWeekSchedule, [dayId]: routineId };
    
    const updatedWeeks = { ...planData.weeks, [weekIdx]: updatedWeek };
    const updatedPlan = { ...planData, weeks: updatedWeeks };
    
    setEditingDay(null);
    await commitPlan(updatedPlan, planData);
  };

  const setManualActiveWeek = async (weekIdx) => {
    const updatedPlan = { ...planData, manualActiveWeek: weekIdx };
    if (!(await commitPlan(updatedPlan, planData))) return;
    toast(`Semana ${weekIdx + 1} establecida como activa`, "success");
  };

  const resetToAutomaticCycle = async () => {
    const today = new Date();
    const updatedPlan = {
      ...planData,
      manualActiveWeek: null,
      startDate: toMadridDateId(today)
    };
    if (!(await commitPlan(updatedPlan, planData))) return;
    toast("Ciclo automático reiniciado desde hoy", "success");
  };

  const saveAsTemplate = async () => {
    if (!newTemplateName.trim()) return;
    try {
      await addDoc(collection(db, 'weekly_templates'), {
        userId: auth.currentUser.uid,
        name: newTemplateName,
        weeksCount: planData.weeksCount,
        weeks: planData.weeks,
        createdAt: new Date()
      });
      setNewTemplateName('');
      setIsSavingTemplate(false);
      toast("Plantilla guardada", "success");
    } catch (error) {
      console.error(error);
      toast("Error al guardar", "error");
    }
  };

  const activateTemplate = async (template) => {
    if (!auth.currentUser) return;
    const ok = await confirm({
      title: `¿Activar plantilla "${template.name}"?`,
      message: 'Esto reemplazará tu planificación actual.',
      confirmLabel: 'Activar',
    });
    if (ok) {
      try {
        let newPlan;
        if (template.weeks) {
          newPlan = {
            weeksCount: template.weeksCount || Object.keys(template.weeks).length || 1,
            weeks: template.weeks,
            startDate: toMadridDateId(new Date()),
            manualActiveWeek: null
          };
        } else if (template.plan) {
          const normalizedLegacy = normalizeWeeklyPlan(template.plan);
          newPlan = normalizedLegacy;
        }

        newPlan = { ...normalizeWeeklyPlan(newPlan), startDate: toMadridDateId(new Date()), manualActiveWeek: null };

        if (!(await commitPlan(newPlan, planData))) return;
        setSelectedWeekTab(0);
        toast("Plantilla activada correctamente", "success");
      } catch (e) {
        console.error(e);
        toast("Error al activar plantilla", "error");
      }
    }
  };

  const deleteTemplate = async (id) => {
    const ok = await confirm({
      title: '¿Eliminar esta plantilla?',
      message: 'Esta acción no se puede deshacer.',
      confirmLabel: 'Eliminar',
      tone: 'danger',
    });
    if (ok) {
      await deleteDoc(doc(db, 'weekly_templates', id));
    }
  };

  const discardPendingPlan = async () => {
    try {
      const ref = doc(db, 'weekly_plans', auth.currentUser.uid);
      await runTransaction(db, async transaction => {
        const snapshot = await transaction.get(ref);
        const data = snapshot.data();
        if (!data?.pendingPlan || data.pendingPlan.effectiveFrom <= toMadridDateId(new Date())) return;
        transaction.delete(doc(ref, 'versions', data.pendingPlan.effectiveFrom));
        transaction.set(ref, { ...normalizeWeeklyPlan(data), updatedAt: serverTimestamp() });
      });
    } catch {
      toast('Error al descartar los cambios', 'error');
    }
  };

  const activeWeekSchedule = planData.weeks[selectedWeekTab] || { 0: null, 1: null, 2: null, 3: null, 4: null, 5: null, 6: null };

  return (
    <div className="mb-12 md:mb-16">
      {pendingPlan && <div role="status" className="mb-4 p-3 rounded-xl bg-accent/10 text-sm">
        <p>{pendingPlanNotice(pendingPlan)}</p>
        <button type="button" onClick={discardPendingPlan} className="mt-2 underline">Descartar cambios</button>
      </div>}
      {/* Templates Section */}
      <div className="flex items-center gap-3 mb-4">
        <div className="p-2 bg-accent/10 rounded-xl">
          <Copy size={20} className="text-accent" />
        </div>
        <h2 className="text-xl font-display font-semibold tracking-tight ">Mis Plantillas</h2>
      </div>

      <div className="mb-8 -mx-4 px-4 md:mx-0 md:px-0">
        {templates.length > 0 ? (
          <div className="flex gap-4 overflow-x-auto pb-6 pt-4 custom-scrollbar">
            {templates.map(tpl => {
              let tplWeeksCount = tpl.weeksCount;
              let activeDays = 0;
              if (tpl.weeks) {
                tplWeeksCount = tplWeeksCount || Object.keys(tpl.weeks).length;
                Object.values(tpl.weeks).forEach(w => {
                  activeDays += Array.from({ length: 7 }, (_, day) => w?.[day]).filter(Boolean).length;
                });
              } else if (tpl.plan) {
                tplWeeksCount = 1;
                activeDays = Object.values(tpl.plan).filter(Boolean).length;
              }
              return (
                <Card key={tpl.id} className="min-w-[240px] p-4 flex-shrink-0 border-accent/20 bg-accent/5 group">
                  <div className="flex justify-between items-start mb-4">
                    <div>
                      <h3 className="text-sm font-bold tracking-tight ">{tpl.name}</h3>
                      <p className="text-xs text-ink-2 font-bold mt-1">
                        {tplWeeksCount} {tplWeeksCount === 1 ? 'Semana' : 'Semanas'} • {activeDays} Días Activos
                      </p>
                    </div>
                    <button onClick={() => deleteTemplate(tpl.id)} className="text-red-500/50 hover:text-red-500 p-1">
                      <Trash2 size={14} />
                    </button>
                  </div>
                  <Button onClick={() => activateTemplate(tpl)} className="w-full text-xs font-semibold bg-accent/10 text-accent hover:bg-accent hover:text-black py-2">
                    Activar
                  </Button>
                </Card>
              );
            })}
          </div>
        ) : (
           <p className="text-xs text-ink-2 mb-4">No tienes plantillas guardadas.</p>
        )}
      </div>

      {/* Cycle & Planning Config Card */}
      <Card className="p-5 md:p-6 mb-8 border-accent/20 bg-gradient-to-br from-accent/[0.03] to-transparent rounded-2xl">
        {/* Top Header Bar: Title + Save Button */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
          <div className="flex items-center gap-3">
            <div className="p-3 bg-accent/10 rounded-2xl flex-shrink-0 text-accent">
              <CalendarDays size={22} />
            </div>
            <div>
              <div className="flex items-center gap-2.5 flex-wrap">
                <h2 className="text-xl md:text-2xl font-display font-semibold tracking-tight ">
                  Planificación del Ciclo
                </h2>
                <Badge variant="primary" className="text-xs font-semibold bg-accent/10 text-accent border-accent/20">
                  {planData.weeksCount} {planData.weeksCount === 1 ? 'semana' : 'semanas'}
                </Badge>
              </div>
              <p className="text-xs text-ink-2 font-bold mt-0.5">
                Organiza tu rotación de entrenamiento
              </p>
            </div>
          </div>

          {!isSavingTemplate ? (
            <Button
              variant="ghost"
              onClick={() => setIsSavingTemplate(true)}
              className="text-xs font-semibold text-accent border border-accent/30 hover:bg-accent hover:text-black transition-all px-4 py-2 self-start sm:self-auto"
            >
              Guardar Ciclo
            </Button>
          ) : (
            <div className="flex items-center gap-2 self-start sm:self-auto">
              <input
                type="text"
                placeholder="Nombre plantilla..."
                value={newTemplateName}
                onChange={e => setNewTemplateName(e.target.value)}
                className="bg-black/60 border border-white/20 p-2 px-3 rounded-xl text-white outline-none focus:border-accent text-xs font-bold "
                autoFocus
                onKeyDown={e => e.key === 'Enter' && saveAsTemplate()}
              />
              <Button onClick={saveAsTemplate} className="text-xs px-3 py-2 bg-accent text-black font-semibold ">
                Guardar
              </Button>
              <Button onClick={() => setIsSavingTemplate(false)} variant="ghost" className="text-xs px-2 text-ink-2">
                ✕
              </Button>
            </div>
          )}
        </div>

        {/* Cycle Length Segmented Selector */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-4 border-t border-line">
          <span className="text-xs font-semibold text-ink-2">Duración del ciclo:</span>

          <div className="flex items-center gap-1.5 p-1.5 bg-black/40 border border-line rounded-2xl flex-wrap">
            {[1, 2, 3].map(num => (
              <button
                key={num}
                onClick={() => { setShowCustomWeeksInput(false); updateWeeksCount(num); }}
                className={`px-4 py-1.5 rounded-xl text-xs font-semibold uppercase transition-all ${
                  planData.weeksCount === num && !showCustomWeeksInput
                    ? 'bg-accent text-black shadow-md '
                    : 'text-white/60 hover:text-white hover:bg-surface-2'
                }`}
              >
                {num} {num === 1 ? 'Semana' : 'Semanas'}
              </button>
            ))}

            {!showCustomWeeksInput ? (
              <button
                onClick={() => setShowCustomWeeksInput(true)}
                className={`px-4 py-1.5 rounded-xl text-xs font-semibold uppercase transition-all ${
                  planData.weeksCount > 3
                    ? 'bg-accent text-black shadow-md '
                    : 'text-white/60 hover:text-white hover:bg-surface-2'
                }`}
              >
                {planData.weeksCount > 3 ? `${planData.weeksCount} Semanas (N)` : '+ Personalizada'}
              </button>
            ) : (
              <div className="flex items-center gap-1.5 px-2">
                <input
                  type="number"
                  min="1"
                  max="12"
                  placeholder="Nº"
                  value={customWeeksVal}
                  onChange={e => setCustomWeeksVal(e.target.value)}
                  className="w-14 bg-black/80 border border-white/20 px-2 py-1 rounded-lg text-white text-xs font-semibold outline-none focus:border-accent text-center"
                  autoFocus
                  onKeyDown={e => {
                    if (e.key === 'Enter') {
                      updateWeeksCount(customWeeksVal);
                      setShowCustomWeeksInput(false);
                    }
                  }}
                />
                <Button
                  onClick={() => {
                    updateWeeksCount(customWeeksVal);
                    setShowCustomWeeksInput(false);
                  }}
                  className="text-xs px-2 py-1 bg-accent text-black font-semibold "
                >
                  OK
                </Button>
                <button
                  onClick={() => setShowCustomWeeksInput(false)}
                  className="text-ink-2 hover:text-white text-xs px-1"
                >
                  ✕
                </button>
              </div>
            )}
          </div>
        </div>
      </Card>

      {/* Week Tabs (if weeksCount > 1) */}
      {planData.weeksCount > 1 && (
        <div className="flex items-center gap-2 overflow-x-auto pb-2 mb-6 custom-scrollbar">
          {Array.from({ length: planData.weeksCount }).map((_, idx) => {
            const isTabSelected = selectedWeekTab === idx;
            const isTabActiveInRealLife = activeWeekIndex === idx;
            return (
              <button
                key={idx}
                onClick={() => setSelectedWeekTab(idx)}
                className={`relative px-5 py-3 rounded-2xl font-display font-semibold text-xs uppercase  transition-all flex items-center gap-2 flex-shrink-0 cursor-pointer ${
                  isTabSelected
                    ? 'bg-accent/15 border-2 border-accent text-accent '
                    : 'bg-surface-2 border border-line text-ink-2 hover:text-white/80 hover:bg-surface-3'
                }`}
              >
                <span>Semana {idx + 1}</span>
                {isTabActiveInRealLife && (
                  <span className="text-xs py-0.5 px-2 rounded-md bg-accent text-black font-semibold ">
                    Activa hoy
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}

      {/* Active Week Details / Manual Switch Controls */}
      {planData.weeksCount > 1 && (
        <div className="flex flex-wrap items-center justify-between gap-3 bg-surface border border-line rounded-2xl p-3 px-4 mb-6">
          <div className="flex items-center gap-2 text-xs font-bold text-white/70">
            <span>En curso actual: <strong className="text-accent ">Semana {activeWeekIndex + 1}</strong></span>
            {typeof planData.manualActiveWeek === 'number' ? (
              <Badge variant="secondary" className="text-xs text-orange-400 border-orange-400/30">
                Fijado Manualmente
              </Badge>
            ) : (
              <span className="text-xs text-ink-2 font-normal ml-1">
                (Avanza automáticamente cada lunes)
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 ml-auto">
            {selectedWeekTab !== activeWeekIndex && (
              <Button
                onClick={() => setManualActiveWeek(selectedWeekTab)}
                variant="secondary"
                className="text-xs py-1 px-3 font-semibold text-accent border-accent/30 hover:bg-accent/10"
              >
                Activar Semana {selectedWeekTab + 1} Ahora
              </Button>
            )}
            {typeof planData.manualActiveWeek === 'number' && (
              <Button
                onClick={resetToAutomaticCycle}
                variant="ghost"
                className="text-xs py-1 px-2 font-semibold text-ink-2 hover:text-white"
                icon={RotateCw}
              >
                Restablecer a Automático
              </Button>
            )}
          </div>
        </div>
      )}

      <label className="flex items-center gap-2 mb-4 text-sm">
        <input type="checkbox" role="switch" checked={activeWeekSchedule.deload === true}
          onChange={event => commitPlan({ ...planData, weeks: { ...planData.weeks,
            [selectedWeekTab]: { ...activeWeekSchedule, deload: event.target.checked } } }, planData)} />
        Semana de descarga
      </label>
      {/* Days Grid for selectedWeekTab */}
      <div className="grid grid-cols-2 md:grid-cols-7 gap-2 md:gap-4">
        {DAYS_OF_WEEK.map((day) => {
          const assignedRoutineId = activeWeekSchedule[day.id];
          const assignedRoutine = routines.find(r => r.id === assignedRoutineId);
          const isEditing = editingDay === day.id;

          return (
            <div key={day.id} className="flex flex-col gap-2">
              <div className="text-xs font-semibold text-ink-2 text-center">{day.label}</div>
              
              {!isEditing ? (
                <button 
                  onClick={() => setEditingDay(day.id)}
                  className={`w-full aspect-[2/1] md:aspect-square flex flex-col items-center justify-center rounded-2xl border transition-all duration-300 p-2 text-center cursor-pointer ${assignedRoutine ? 'bg-accent/10 border-accent/30 text-accent hover:bg-accent/20' : 'bg-surface-2 border-line text-ink-3 hover:bg-surface-3 hover:text-ink-2 border-dashed'}`}
                >
                  {assignedRoutine ? (
                    <span className="text-xs font-semibold tracking-tight leading-tight line-clamp-2">{toSentenceCase(assignedRoutine.name)}</span>
                  ) : (
                    <Plus size={16} />
                  )}
                </button>
              ) : (
                <div className="w-full relative z-[120]">
                  <Card className="absolute top-0 left-0 w-full min-w-[200px] p-2 bg-black/95 border-accent/40 shadow-[0_20px_50px_rgba(0,0,0,0.8)] backdrop-blur-xl">
                    <p className="text-xs font-semibold text-ink-2 mb-2 px-2">Selecciona rutina</p>
                    <div className="space-y-1 max-h-[200px] overflow-y-auto pr-1 custom-scrollbar">
                      <button 
                        onClick={() => assignRoutineToDay(day.id, null)}
                        className="w-full text-left px-3 py-2 rounded-xl text-xs font-bold text-red-400 hover:bg-red-500/10 transition-colors"
                      >
                        DESCANSO (Ninguna)
                      </button>
                      {routines.map(r => (
                        <button 
                          key={r.id}
                          onClick={() => assignRoutineToDay(day.id, r.id)}
                          className="w-full text-left px-3 py-2 rounded-xl text-xs font-bold text-white hover:bg-surface-3 hover:text-accent transition-colors line-clamp-1"
                        >
                          {toSentenceCase(r.name)}
                        </button>
                      ))}
                    </div>
                    <button onClick={() => setEditingDay(null)} className="w-full mt-2 py-1.5 text-xs font-semibold text-ink-2 hover:text-white ">Cerrar</button>
                  </Card>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};

const RoutinesView = ({ onStartRoutine, onEditRoutine }) => {
  const [menuRoutineId, setMenuRoutineId] = useState(null);
  const toast = useToast();
  const confirm = useConfirm();
  const [routines, setRoutines] = useState([]);
  const [loading, setLoading] = useState(true);
  const [isCreating, setIsCreating] = useState(false);
  const [newRoutineName, setNewRoutineName] = useState('');
  const [showJsonModal, setShowJsonModal] = useState(false);
  const { workouts } = useWorkouts();
  // Duración estimada y media real de cada rutina
  const durations = useMemo(() => buildRoutineDurations(routines, workouts), [routines, workouts]);

  useEffect(() => {
    if (!auth.currentUser) return;
    
    const q = query(
      collection(db, 'routines'),
      where('userId', '==', auth.currentUser.uid)
    );
    
    const unsubscribe = onSnapshot(q, (snapshot) => {
      setRoutines(snapshot.docs.map(d => ({ id: d.id, ...d.data() })));
      setLoading(false);
    });

    return () => unsubscribe();
  }, []);

  const createRoutine = async () => {
    const cleanName = sanitizeString(newRoutineName, 100).trim();
    if (!cleanName) return;
    
    try {
      const docRef = await addDoc(collection(db, 'routines'), {
        userId: auth.currentUser.uid,
        name: cleanName,
        exercises: [],
        createdAt: new Date()
      });
      setNewRoutineName('');
      setIsCreating(false);
      onEditRoutine({ id: docRef.id, name: cleanName, exercises: [] });
    } catch (error) {
      console.error("Error creating routine:", error);
    }
  };

  const importRoutinesFromJson = async (rawParsedRoutines) => {
    if (!auth.currentUser) return;
    
    try {
      const parsedRoutines = validateAndSanitizeRoutinesList(rawParsedRoutines);

      // 1. Fetch current custom exercises
      const qCustom = query(collection(db, 'custom_exercises'), where('userId', '==', auth.currentUser.uid));
      const snap = await getDocs(qCustom);
      const customEx = snap.docs.map(d => {
        const data = d.data();
        return { ...data, docId: d.id, exerciseId: data.exerciseId || data.id || d.id };
      });

      // 2. Build a Set of all known exercises (both base and custom)
      const knownExerciseKeys = new Set();
      Object.values(STATIC_EXERCISES).flat().forEach(ex => {
        knownExerciseKeys.add(ex.exerciseId);
        knownExerciseKeys.add(ex.name.toUpperCase());
      });
      const customIdByName = new Map();
      customEx.forEach(ex => {
        if (ex.exerciseId) knownExerciseKeys.add(ex.exerciseId);
        if (ex.name) {
          knownExerciseKeys.add(ex.name.toUpperCase());
          customIdByName.set(normalizeExerciseString(ex.name), ex.exerciseId || null);
        }
      });

      // 3. Find and create missing exercises only if truly unknown
      for (const r of parsedRoutines) {
        if (!r.exercises) continue;
        for (const ex of r.exercises) {
          if (!ex.name && !ex.exerciseId) continue;
          const resolved = resolveExercise(ex);
          // Si es base, nunca crearlo en custom_exercises
          if (resolved.isBase) continue;

          const normName = resolved.name.toUpperCase();
          if (!knownExerciseKeys.has(normName) && (!resolved.exerciseId || !knownExerciseKeys.has(resolved.exerciseId))) {
            const customExerciseId = `custom-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
            const newExData = {
              name: normName,
              muscle: resolved.muscle || ex.muscle || 'OTROS',
              type: resolved.type || ex.type || 'FUERZA',
              userId: auth.currentUser.uid,
              exerciseId: customExerciseId,
              id: customExerciseId
            };
            await addDoc(collection(db, 'custom_exercises'), newExData);
            knownExerciseKeys.add(normName);
            knownExerciseKeys.add(customExerciseId);
            customIdByName.set(normalizeExerciseString(normName), customExerciseId);
          }
        }
      }

      // 4. Import the routines with canonical snapshots
      for (const r of parsedRoutines) {
        if (!r.name) continue;
        
        const processedExercises = (r.exercises || []).map(ex => {
          const importedExerciseId = ex.exerciseId || customIdByName.get(normalizeExerciseString(ex.name));
          const canonical = canonicalizeExerciseSnapshot({
            ...ex,
            ...(importedExerciseId ? { exerciseId: importedExerciseId } : {})
          });
          return {
            ...(canonical.exerciseId ? { exerciseId: canonical.exerciseId } : {}),
            name: canonical.name || 'UNKNOWN',
            muscle: canonical.muscle || 'OTROS',
            type: canonical.type || 'FUERZA',
            mainName: canonical.mainName || canonical.name || 'UNKNOWN',
            mainMuscle: canonical.mainMuscle || canonical.muscle || 'OTROS',
            mainType: canonical.mainType || canonical.type || 'FUERZA',
            ...(canonical.mainExerciseId ? { mainExerciseId: canonical.mainExerciseId } : {}),
            alternatives: (canonical.alternatives || []).map(alt => {
              const canonAlt = canonicalizeExerciseSnapshot(alt);
              return {
                ...(canonAlt.exerciseId ? { exerciseId: canonAlt.exerciseId } : {}),
                name: canonAlt.name || '',
                muscle: canonAlt.muscle || 'OTROS',
                type: canonAlt.type || 'FUERZA'
              };
            }),
            sets: ex.sets || []
          };
        });

        await addDoc(collection(db, 'routines'), {
          userId: auth.currentUser.uid,
          name: r.name,
          exercises: processedExercises,
          createdAt: new Date()
        });
      }
      toast("Rutinas y ejercicios nuevos importados con éxito.", 'success');
    } catch (err) {
      console.error("Error importando rutinas:", err);
      toast("Hubo un error importando las rutinas.", 'error');
    }
  };

  const [replaceTargetId, setReplaceTargetId] = useState(null);

  const replaceRoutineExercisesFromJson = async (targetRoutineId, parsedData) => {
    if (!auth.currentUser || !targetRoutineId) return;

    try {
      let rawExercises = [];
      if (Array.isArray(parsedData)) {
        if (parsedData[0]?.exercises) {
          rawExercises = parsedData[0].exercises;
        } else if (parsedData[0]?.name) {
          rawExercises = parsedData;
        }
      } else if (parsedData?.exercises) {
        rawExercises = parsedData.exercises;
      }

      if (!rawExercises || rawExercises.length === 0) {
        toast("No se encontraron ejercicios válidos en el JSON.", 'warning');
        return;
      }

      // 1. Fetch current custom exercises
      const qCustom = query(collection(db, 'custom_exercises'), where('userId', '==', auth.currentUser.uid));
      const snap = await getDocs(qCustom);
      const customEx = snap.docs.map(d => {
        const data = d.data();
        return { ...data, docId: d.id, exerciseId: data.exerciseId || data.id || d.id };
      });

      const knownExerciseKeys = new Set();
      Object.values(STATIC_EXERCISES).flat().forEach(ex => {
        knownExerciseKeys.add(ex.exerciseId);
        knownExerciseKeys.add(ex.name.toUpperCase());
      });
      const customIdByName = new Map();
      customEx.forEach(ex => {
        if (ex.exerciseId) knownExerciseKeys.add(ex.exerciseId);
        if (ex.name) {
          knownExerciseKeys.add(ex.name.toUpperCase());
          customIdByName.set(normalizeExerciseString(ex.name), ex.exerciseId || null);
        }
      });

      // 2. Create missing custom exercises only if truly unknown
      for (const ex of rawExercises) {
        if (!ex.name && !ex.exerciseId) continue;
        const resolved = resolveExercise(ex);
        if (resolved.isBase) continue;

        const normName = resolved.name.toUpperCase();
        if (!knownExerciseKeys.has(normName) && (!resolved.exerciseId || !knownExerciseKeys.has(resolved.exerciseId))) {
          const customExerciseId = `custom-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
          const newExData = {
            name: normName,
            muscle: resolved.muscle || ex.muscle || 'OTROS',
            type: resolved.type || ex.type || 'FUERZA',
            userId: auth.currentUser.uid,
            exerciseId: customExerciseId,
            id: customExerciseId
          };
          await addDoc(collection(db, 'custom_exercises'), newExData);
          knownExerciseKeys.add(normName);
          knownExerciseKeys.add(customExerciseId);
          customIdByName.set(normalizeExerciseString(normName), customExerciseId);
        }
      }

      // 3. Process exercises with canonical snapshots
      const processedExercises = rawExercises.map(ex => {
        const importedExerciseId = ex.exerciseId || customIdByName.get(normalizeExerciseString(ex.name));
        const canonical = canonicalizeExerciseSnapshot({
          ...ex,
          ...(importedExerciseId ? { exerciseId: importedExerciseId } : {})
        });
        return {
          ...(canonical.exerciseId ? { exerciseId: canonical.exerciseId } : {}),
          name: canonical.name || 'UNKNOWN',
          muscle: canonical.muscle || 'OTROS',
          type: canonical.type || 'FUERZA',
          mainName: canonical.mainName || canonical.name || 'UNKNOWN',
          mainMuscle: canonical.mainMuscle || canonical.muscle || 'OTROS',
          mainType: canonical.mainType || canonical.type || 'FUERZA',
          ...(canonical.mainExerciseId ? { mainExerciseId: canonical.mainExerciseId } : {}),
          alternatives: (canonical.alternatives || []).map(alt => {
            const canonAlt = canonicalizeExerciseSnapshot(alt);
            return {
              ...(canonAlt.exerciseId ? { exerciseId: canonAlt.exerciseId } : {}),
              name: canonAlt.name || '',
              muscle: canonAlt.muscle || 'OTROS',
              type: canonAlt.type || 'FUERZA'
            };
          }),
          sets: ex.sets || []
        };
      });

      // 4. Update ONLY exercises on the target routine
      await updateDoc(doc(db, 'routines', targetRoutineId), {
        exercises: processedExercises
      });

      const targetRoutine = routines.find(r => r.id === targetRoutineId);
      toast(`Ejercicios de "${targetRoutine?.name || 'Rutina'}" reemplazados con éxito.`, 'success');
    } catch (err) {
      console.error("Error reemplazando ejercicios de rutina:", err);
      toast("Hubo un error al actualizar la rutina.", 'error');
    }
  };

  const deleteRoutine = async (id) => {
    const ok = await confirm({
      title: '¿Eliminar esta rutina?',
      message: 'Esta acción no se puede deshacer.',
      confirmLabel: 'Eliminar',
      tone: 'danger',
    });
    if (ok) {
        await deleteDoc(doc(db, 'routines', id));
    }
  };

  if (loading) return null;

  return (
    <div className="max-w-[850px] mx-auto px-4 md:px-8 pt-5 md:pt-10 pb-8 select-none">
      <header className="reveal flex items-center justify-between gap-3 mb-4">
        <h1 className="text-2xl md:text-4xl font-display font-bold tracking-tight text-white">Rutinas</h1>
        <button
          type="button"
          onClick={() => setShowJsonModal(true)}
          className="h-10 px-3 rounded-xl bg-surface-2 hover:bg-surface-3 text-sm font-medium flex items-center gap-2 transition-colors cursor-pointer"
        >
          <FileJson size={16} className="text-ink-2" />
          Importar / exportar
        </button>
      </header>

      <div className="space-y-2 mb-8">
        {routines.map(routine => {
          const count = routine.exercises?.length || 0;
          const menuOpen = menuRoutineId === routine.id;
          const displayName = toSentenceCase(routine.name);
          const duration = durations.get(routine.id)?.label;
          return (
            <div key={routine.id} className="reveal bg-surface border border-line rounded-2xl p-3 pl-4 flex items-center gap-2">
              <button type="button" onClick={() => onEditRoutine(routine)} className="flex-1 min-w-0 text-left cursor-pointer" title="Editar rutina">
                <p className="text-base font-semibold line-clamp-2 leading-snug">{displayName}</p>
                <p className="text-sm text-ink-2 mt-0.5">
                  {count} {count === 1 ? 'ejercicio' : 'ejercicios'}
                  {duration && <span className="routine-duration num"> · {duration}</span>}
                </p>
              </button>

              <button
                type="button"
                onClick={() => onStartRoutine(routine)}
                aria-label={`Iniciar ${displayName}`}
                title={`Iniciar ${displayName}`}
                className="h-11 w-11 rounded-xl bg-surface-2 hover:bg-surface-3 border border-line text-accent flex items-center justify-center cursor-pointer active:scale-[0.97] transition-colors shrink-0"
              >
                <Play size={16} fill="currentColor" />
              </button>

              <div className="relative shrink-0">
                <button
                  type="button"
                  onClick={() => setMenuRoutineId(menuOpen ? null : routine.id)}
                  className="h-11 w-10 rounded-xl flex items-center justify-center text-ink-2 hover:bg-surface-2 cursor-pointer"
                  aria-label={`Opciones de ${displayName}`}
                  aria-expanded={menuOpen}
                >
                  <MoreHorizontal size={20} />
                </button>
                {menuOpen && (
                  <>
                    <div className="fixed inset-0 z-[60]" onClick={() => setMenuRoutineId(null)} />
                    <div className="absolute right-0 top-full mt-1 z-[70] w-60 bg-surface-3 border border-line rounded-xl shadow-xl p-1" role="menu">
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => { setMenuRoutineId(null); onEditRoutine(routine); }}
                        className="w-full h-11 px-3 rounded-lg flex items-center gap-3 text-sm font-medium text-left cursor-pointer hover:bg-white/5"
                      >
                        <Edit2 size={16} className="text-ink-2" /> Editar
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => { setMenuRoutineId(null); setReplaceTargetId(routine.id); setShowJsonModal(true); }}
                        className="w-full h-11 px-3 rounded-lg flex items-center gap-3 text-sm font-medium text-left cursor-pointer hover:bg-white/5"
                      >
                        <RotateCw size={16} className="text-ink-2" /> Reemplazar desde JSON
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => { setMenuRoutineId(null); deleteRoutine(routine.id); }}
                        className="w-full h-11 px-3 rounded-lg flex items-center gap-3 text-sm font-medium text-left text-red-400 cursor-pointer hover:bg-white/5"
                      >
                        <Trash2 size={16} /> Eliminar
                      </button>
                    </div>
                  </>
                )}
              </div>
            </div>
          );
        })}

        {routines.length === 0 && !isCreating && (
          <div className="py-10 px-6 text-center">
            <div className="w-14 h-14 rounded-2xl bg-surface mx-auto flex items-center justify-center text-ink-3 mb-4">
              <Dumbbell size={26} />
            </div>
            <p className="text-lg font-semibold">Crea tu primera rutina</p>
            <p className="text-sm text-ink-2 mt-1">Guarda tus ejercicios habituales para empezar más rápido.</p>
          </div>
        )}

        {isCreating ? (
          <div className="bg-surface border border-line rounded-2xl p-3">
            <input
              autoFocus
              type="text"
              placeholder="Nombre de la rutina"
              className="w-full h-11 px-3 rounded-xl bg-surface-2 border border-transparent text-white text-base outline-none focus:border-accent placeholder:text-ink-3 select-text"
              value={newRoutineName}
              onChange={(e) => setNewRoutineName(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && createRoutine()}
            />
            <div className="grid grid-cols-2 gap-2 mt-2">
              <button
                type="button"
                onClick={() => { setIsCreating(false); setNewRoutineName(''); }}
                className="h-11 rounded-xl bg-surface-2 hover:bg-surface-3 text-sm font-medium cursor-pointer transition-colors"
              >
                Cancelar
              </button>
              <button type="button" onClick={createRoutine} className="h-11 rounded-xl bg-accent text-black text-sm font-semibold cursor-pointer">
                Crear
              </button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setIsCreating(true)}
            className="w-full h-12 rounded-2xl bg-surface-2 hover:bg-surface-3 text-sm font-medium flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <Plus size={18} /> Nueva rutina
          </button>
        )}
      </div>

      <WeeklyPlanner routines={routines} />

      <JsonImportExportModal 
        isOpen={showJsonModal} 
        onClose={() => {
          setShowJsonModal(false);
          setReplaceTargetId(null);
        }} 
        routines={routines} 
        onImport={importRoutinesFromJson}
        onReplaceExercises={replaceRoutineExercisesFromJson}
        initialTargetRoutineId={replaceTargetId}
      />
    </div>
  );
};

export default RoutinesView;
