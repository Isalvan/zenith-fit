import React, { useState, useEffect, useMemo } from 'react';
import { Plus, Trash2, Save, ChevronLeft, Zap, Dumbbell, Sparkles, Calendar, Info, X, GripVertical, Clock, FileText } from 'lucide-react';
import { motion, AnimatePresence, Reorder, useDragControls } from 'framer-motion';
import { EXERCISES as STATIC_EXERCISES } from '../db/exercises';
import { db, auth } from '../firebase';
import { collection, addDoc, serverTimestamp, doc, updateDoc, getDocs, query, where } from 'firebase/firestore';
import { Card } from './ui/Card';
import { Button } from './ui/Button';
import { Badge } from './ui/Badge';
import { Input } from './ui/Input';

const RPETooltip = () => (
  <div className="absolute bottom-full left-0 mb-4 w-64 md:w-72 bg-black border-2 border-accent/40 p-4 md:p-5 rounded-2xl shadow-[0_20px_80px_rgba(0,0,0,1)] z-[100] text-left ring-1 ring-white/10 opacity-[0.98]">
    <div className="flex items-center gap-2 mb-4">
        <div className="p-1.5 bg-accent/20 rounded-lg text-accent">
            <Info size={14} />
        </div>
        <p className="text-[0.7rem] font-black text-white tracking-[0.2em] uppercase">¿Cuánto te ha costado?</p>
    </div>
    <div className="space-y-1.5">
      {[
        { val: '10', title: 'AL LÍMITE', color: 'text-red-500', desc: 'Fallo total' },
        { val: '8-9', title: 'MUY DURO', color: 'text-orange-500', desc: '1 rep en reserva' },
        { val: '5-7', title: 'MODERADO', color: 'text-accent', desc: 'Controlado' },
        { val: '1-4', title: 'SUAVE', color: 'text-white/40', desc: 'Calentamiento' }
      ].map((item) => (
        <div key={item.val} className="flex items-center justify-between p-2.5 rounded-xl bg-white/[0.07] border border-white/5">
          <div className="flex items-center gap-3">
            <span className={`font-black text-xs ${item.color} w-6`}>{item.val}</span>
            <span className="text-[0.6rem] font-bold text-white uppercase">{item.title}</span>
          </div>
          <span className="text-[0.55rem] text-white/20 italic">{item.desc}</span>
        </div>
      ))}
    </div>
  </div>
);

const ExerciseCard = ({ 
  exercise, 
  onAddSet, 
  onUpdateSet, 
  onRemoveSet, 
  onRemoveExercise,
  dragControls
}) => {
  const [showRPEInfo, setShowRPEInfo] = useState(false);

  return (
    <Card className="border-l-2 border-accent group text-left relative pl-10 md:pl-12 select-none overflow-hidden mb-4 md:mb-6">
      {/* Zona de Arrastre */}
      <div 
        className="absolute left-0 top-0 bottom-0 w-8 md:w-10 flex items-center justify-center cursor-grab active:cursor-grabbing hover:bg-white/5 transition-colors border-r border-white/5 touch-none"
        onPointerDown={(e) => dragControls.start(e)}
      >
        <GripVertical size={16} className="text-white/10 group-hover:text-accent/40 transition-colors" />
      </div>

      <div className="flex justify-between items-start mb-4 md:mb-6 pr-2">
        <div>
          <h3 className="text-lg md:text-xl font-bold tracking-tight group-hover:text-accent transition-colors uppercase leading-tight">
            {exercise.name}
          </h3>
          <div className="flex gap-2 mt-2">
            <Badge variant="primary" className="text-[0.5rem] md:text-[0.6rem]">{exercise.muscle}</Badge>
            <Badge variant="muted" className="text-[0.5rem] md:text-[0.6rem]">{exercise.type}</Badge>
          </div>
        </div>
        <button 
          onClick={() => onRemoveExercise(exercise.id)} 
          className="p-2 text-red-500/40 hover:text-red-500 hover:bg-red-500/10 rounded-lg transition-all cursor-pointer shrink-0"
        >
          <Trash2 size={18} />
        </button>
      </div>

      {/* Cabeceras - Solo visibles en PC */}
      <div className="hidden md:grid grid-cols-[1fr_1fr_1fr_80px_40px] gap-4 mb-3 text-[0.6rem] font-black tracking-widest uppercase items-center">
        <span className="text-white/30 px-1">Peso (kg)</span>
        <span className="text-white/30 px-1">Reps</span>
        <div className="relative">
          <button 
            onMouseEnter={() => setShowRPEInfo(true)}
            onMouseLeave={() => setShowRPEInfo(false)}
            onClick={() => setShowRPEInfo(!showRPEInfo)}
            className="flex items-center gap-1.5 text-white/30 hover:text-accent transition-colors cursor-help group/rpe"
          >
            <span>RPE</span>
            <Info size={10} className="group-hover/rpe:scale-110 transition-transform" />
          </button>
          <AnimatePresence>
            {showRPEInfo && (
              <motion.div initial={{ opacity: 0, y: 10, scale: 0.95 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 10, scale: 0.95 }} className="absolute bottom-full left-0 z-[100] pointer-events-none">
                <RPETooltip />
              </motion.div>
            )}
          </AnimatePresence>
        </div>
        <span className="text-center text-white/30">Serie</span>
        <span className="sr-only">Borrar</span>
      </div>

      {/* Listado de Series */}
      <div className="space-y-3 md:space-y-2">
        <AnimatePresence initial={false}>
          {exercise.sets.map((set, idx) => (
            <motion.div 
              key={idx}
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, x: 20 }}
              className="flex flex-col md:grid md:grid-cols-[1fr_1fr_1fr_80px_40px] gap-2 md:gap-4 items-start md:items-center bg-white/[0.03] md:bg-transparent p-3 md:p-0 rounded-2xl border border-white/5 md:border-none"
            >
              {/* Layout Móvil: Etiquetas y inputs en fila */}
              <div className="flex md:contents w-full gap-2">
                <div className="flex-1">
                    <span className="md:hidden text-[0.55rem] font-black text-white/20 uppercase mb-1.5 block px-1">Peso</span>
                    <Input 
                        type="number" 
                        inputMode="decimal"
                        placeholder="0" 
                        value={set.weight} 
                        onChange={(e) => onUpdateSet(exercise.id, idx, 'weight', e.target.value)} 
                        className="select-text h-11 md:h-10 text-base md:text-sm"
                    />
                </div>
                <div className="flex-1">
                    <span className="md:hidden text-[0.55rem] font-black text-white/20 uppercase mb-1.5 block px-1">Reps</span>
                    <Input 
                        type="number" 
                        inputMode="numeric"
                        placeholder="0" 
                        value={set.reps} 
                        onChange={(e) => onUpdateSet(exercise.id, idx, 'reps', e.target.value)} 
                        className="select-text h-11 md:h-10 text-base md:text-sm"
                    />
                </div>
                <div className="flex-1">
                    <span className="md:hidden text-[0.55rem] font-black text-white/20 uppercase mb-1.5 block px-1 text-accent/60">RPE</span>
                    <Input 
                        type="number" 
                        inputMode="decimal"
                        placeholder="-" 
                        value={set.rpe} 
                        onChange={(e) => onUpdateSet(exercise.id, idx, 'rpe', e.target.value)} 
                        className="select-text h-11 md:h-10 text-base md:text-sm border-accent/10 focus:border-accent/40"
                    />
                </div>
              </div>

              {/* Número de serie y Borrar (En móvil abajo o en línea) */}
              <div className="flex items-center justify-between w-full md:contents mt-2 md:mt-0 pt-2 md:pt-0 border-t border-white/5 md:border-none">
                <div className="text-center text-[0.6rem] md:text-[0.7rem] font-black text-white/30 uppercase tracking-widest bg-white/5 px-4 py-2 md:py-3 rounded-xl border border-white/5 w-16 md:w-20 shrink-0">
                    #{idx + 1}
                </div>
                <button 
                    onClick={() => onRemoveSet(exercise.id, idx)}
                    className="flex items-center justify-center p-3 text-white/10 hover:text-red-500 transition-colors cursor-pointer group/del md:w-10 shrink-0 active:scale-95"
                >
                    <X size={18} className="group-hover/del:scale-125 transition-transform" />
                    <span className="md:hidden text-[0.65rem] font-bold uppercase ml-2 text-white/20">Eliminar serie</span>
                </button>
              </div>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>

      <Button 
        variant="ghost" 
        onClick={() => onAddSet(exercise.id)} 
        className="w-full mt-4 border border-dashed border-white/10 hover:border-accent/40 rounded-2xl py-3.5 md:py-3 active:bg-accent/5 transition-colors"
        icon={Plus}
      >
        Añadir serie
      </Button>
    </Card>
  );
};

const DraggableExercise = ({ exercise, onAddSet, onUpdateSet, onRemoveSet, onRemoveExercise }) => {
    const dragControls = useDragControls();
    
    return (
        <Reorder.Item
            value={exercise}
            id={exercise.id}
            dragListener={false}
            dragControls={dragControls}
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95 }}
            className="mb-4 md:mb-6 list-none select-none"
        >
            <ExerciseCard 
                exercise={exercise}
                onAddSet={onAddSet}
                onUpdateSet={onUpdateSet}
                onRemoveSet={onRemoveSet}
                onRemoveExercise={onRemoveExercise}
                dragControls={dragControls}
            />
        </Reorder.Item>
    );
};

const WorkoutLogger = ({ onBack, editData = null }) => {
  const [exercises, setExercises] = useState([]);
  const [isSaving, setIsSaving] = useState(false);
  const [showLibrary, setShowLibrary] = useState(false);
  const [isCreatingExercise, setIsCreatingExercise] = useState(false);
  
  // Nuevo estado para contexto de la IA
  const [duration, setDuration] = useState('');
  const [notes, setNotes] = useState('');
  
  const [customExercises, setCustomExercises] = useState([]);
  const [newEx, setNewEx] = useState({ name: '', muscle: 'PECHO', type: 'MANCUERNA' });

  const displayDate = useMemo(() => {
    const date = editData?.createdAt ? (editData.createdAt instanceof Date ? editData.createdAt : editData.createdAt.toDate()) : new Date();
    return date.toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' }).toUpperCase();
  }, [editData]);

  useEffect(() => {
    const fetchCustom = async () => {
        if (!auth.currentUser) return;
        const q = query(collection(db, 'custom_exercises'), where('userId', '==', auth.currentUser.uid));
        const snap = await getDocs(q);
        setCustomExercises(snap.docs.map(doc => doc.data()));
    };
    fetchCustom();
  }, []);

  useEffect(() => {
    if (editData) {
        if (editData.exercises) {
            setExercises(editData.exercises.map((ex, i) => ({
                id: Date.now() + i,
                ...ex
            })));
        }
        if (editData.duration) setDuration(editData.duration.toString());
        if (editData.notes) setNotes(editData.notes);
    }
  }, [editData]);

  const fullLibrary = (() => {
    const lib = { ...STATIC_EXERCISES };
    customExercises.forEach(ex => {
        if (!lib[ex.muscle]) lib[ex.muscle] = [];
        if (!lib[ex.muscle].find(e => e.name === ex.name)) {
            lib[ex.muscle].push(ex);
        }
    });
    return lib;
  })();

  const createExercise = async () => {
    if (!newEx.name) return alert("Ponle un nombre al ejercicio");
    const exercise = { ...newEx, name: newEx.name.toUpperCase(), id: `custom-${Date.now()}`, userId: auth.currentUser.uid };
    try {
        await addDoc(collection(db, 'custom_exercises'), exercise);
        setCustomExercises([...customExercises, exercise]);
        setIsCreatingExercise(false);
        setNewEx({ name: '', muscle: 'PECHO', type: 'MANCUERNA' });
    } catch (err) {
        console.error(err);
    }
  };

  const addExerciseFromLibrary = (exercise) => {
    setExercises([...exercises, { 
      id: Date.now(), 
      name: exercise.name,
      muscle: exercise.muscle,
      type: exercise.type || 'FUERZA',
      sets: [{ weight: '', reps: '', rpe: '' }] 
    }]);
    setShowLibrary(false);
  };

  const addSet = (exerciseId) => {
    setExercises(exercises.map(ex => 
      ex.id === exerciseId 
        ? { ...ex, sets: [...ex.sets, { weight: '', reps: '', rpe: '' }] }
        : ex
    ));
  };

  const removeSet = (exerciseId, setIndex) => {
    setExercises(exercises.map(ex => 
      ex.id === exerciseId 
        ? { ...ex, sets: ex.sets.filter((_, i) => i !== setIndex) }
        : ex
    ));
  };

  const updateSet = (exerciseId, setIndex, field, value) => {
    setExercises(exercises.map(ex => 
      ex.id === exerciseId 
        ? { ...ex, sets: ex.sets.map((set, idx) => 
            idx === setIndex ? { ...set, [field]: value } : set
          )}
        : ex
    ));
  };

  const removeExercise = (id) => {
    setExercises(exercises.filter(ex => ex.id !== id));
  };

  const saveWorkout = async () => {
    if (!auth.currentUser || exercises.length === 0 || isSaving) return;
    setIsSaving(true);
    
    const workoutData = {
      userId: auth.currentUser.uid,
      name: displayDate,
      duration: Number(duration) || null,
      notes: notes || null,
      exercises: exercises.map(ex => ({
        name: ex.name,
        muscle: ex.muscle,
        type: ex.type,
        sets: ex.sets.map(s => ({
          weight: Number(s.weight) || 0,
          reps: Number(s.reps) || 0,
          rpe: Number(s.rpe) || 0
        }))
      })),
      updatedAt: serverTimestamp()
    };

    try {
      if (editData?.id) {
          await updateDoc(doc(db, 'workouts', editData.id), workoutData);
      } else {
          workoutData.createdAt = serverTimestamp();
          await addDoc(collection(db, 'workouts'), workoutData);
      }
      setIsSaving(false);
      setExercises([]);
      if (onBack) onBack();
    } catch (err) {
      console.error(err);
      setIsSaving(false);
    }
  };

  return (
    <div className="max-w-[850px] mx-auto px-4 md:px-[5%] py-4 md:py-12 select-none">
      <div className="flex items-center justify-between mb-6 md:mb-12">
        <Button variant="ghost" onClick={onBack} className="px-3 md:px-0 text-white/40 hover:text-white" icon={ChevronLeft}>
            <span className="text-[0.65rem] font-black tracking-widest uppercase">{editData ? 'CANCELAR' : 'VOLVER'}</span>
        </Button>
        <div className="flex flex-col items-end md:hidden">
            <Badge variant="muted" className="text-[0.5rem] font-black tracking-[0.15em] border-accent/20 text-accent/80">
                {editData ? 'MODO EDICIÓN' : 'ENTRENAMIENTO'}
            </Badge>
        </div>
      </div>

      <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="mb-8 md:mb-16 text-center">
        <div className="hidden md:flex items-center justify-center gap-2 mb-4">
            <Calendar size={14} className="text-accent" />
            <Badge variant="muted" className="text-[0.55rem] md:text-xs tracking-widest">{editData ? 'MODO EDICIÓN' : 'NUEVO PROTOCOLO'}</Badge>
        </div>
        <h1 className="text-4xl md:text-7xl font-display font-black bg-zenith-gradient bg-clip-text text-transparent uppercase tracking-tighter py-1 leading-[0.9] min-h-[1.1em]">
            {displayDate}
        </h1>
        <p className="md:hidden text-[0.6rem] font-bold text-white/20 tracking-[0.3em] uppercase mt-3 italic">Registro de actividad</p>
      </motion.div>

      <div className="flex flex-col pb-24 md:pb-0">
        <Reorder.Group axis="y" values={exercises} onReorder={setExercises}>
            <AnimatePresence mode="popLayout">
                {exercises.map((ex) => (
                    <DraggableExercise
                        key={ex.id}
                        exercise={ex}
                        onAddSet={addSet}
                        onUpdateSet={updateSet}
                        onRemoveSet={removeSet}
                        onRemoveExercise={removeExercise}
                    />
                ))}
            </AnimatePresence>
        </Reorder.Group>

        {exercises.length === 0 && (
          <Card className="py-24 md:py-32 text-center border-dashed border-white/5 mb-8 bg-white/[0.01]">
            <div className="flex flex-col items-center gap-6 text-white/10">
              <Dumbbell size={56} className="md:size-64 opacity-20" />
              <div className="space-y-2">
                <p className="text-[0.7rem] md:text-xs font-black tracking-[0.3em] uppercase px-4 text-white/40">Protocolo vacío</p>
                <p className="text-[0.55rem] font-bold text-white/10 uppercase tracking-widest">Añade un ejercicio para comenzar</p>
              </div>
            </div>
          </Card>
        )}

        {/* Panel de Contexto para la IA */}
        {exercises.length > 0 && (
          <Card className="p-5 md:p-8 mb-8 border-accent/10 bg-accent/[0.02] rounded-3xl md:rounded-[2.5rem]">
            <div className="flex items-center gap-3 mb-6">
                <div className="p-2 bg-accent/10 rounded-xl">
                    <Sparkles size={16} className="text-accent" />
                </div>
                <h3 className="text-[0.65rem] font-black uppercase tracking-[0.2em] text-white/60">Contexto de Sesión</h3>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 md:gap-6">
                <div className="space-y-2">
                    <label className="text-[0.55rem] font-black text-white/30 uppercase tracking-widest flex items-center gap-2">
                        <Clock size={12} /> Tiempo activo (min)
                    </label>
                    <Input 
                        type="number" 
                        inputMode="numeric"
                        placeholder="Ej: 60" 
                        value={duration} 
                        onChange={(e) => setDuration(e.target.value)} 
                        className="bg-white/[0.02] border-white/5 focus:border-accent"
                    />
                </div>
                <div className="space-y-2">
                    <label className="text-[0.55rem] font-black text-white/30 uppercase tracking-widest flex items-center gap-2">
                        <FileText size={12} /> Notas del atleta
                    </label>
                    <Input 
                        type="text" 
                        placeholder="Sensaciones, molestias, PRs..." 
                        value={notes} 
                        onChange={(e) => setNotes(e.target.value)} 
                        className="bg-white/[0.02] border-white/5 focus:border-accent"
                    />
                </div>
            </div>
          </Card>
        )}

        {/* Botones Flotantes o Fijos en móvil */}
        <div className="fixed bottom-0 left-0 right-0 p-4 bg-black/80 backdrop-blur-xl border-t border-white/5 md:relative md:bg-transparent md:border-none md:p-0 z-[100] md:z-auto">
            <div className="grid grid-cols-2 gap-3 max-w-[850px] mx-auto">
              <Button variant="secondary" className="w-full py-4 md:py-6 rounded-2xl md:rounded-3xl border-white/10" onClick={() => setShowLibrary(true)} icon={Plus}>
                <span className="text-[0.65rem] md:text-xs font-black tracking-widest uppercase">Ejercicio</span>
              </Button>
              
              <Button onClick={saveWorkout} disabled={isSaving || (exercises.length === 0 && !editData)} className="py-4 md:py-6 rounded-2xl md:rounded-3xl font-black bg-accent text-black shadow-[0_10px_40px_rgba(var(--accent-rgb),0.2)]" icon={Save}>
                <span className="text-[0.65rem] md:text-xs font-black tracking-widest uppercase">{isSaving ? '...' : (editData ? 'ACTUALIZAR' : 'GUARDAR')}</span>
              </Button>
            </div>
        </div>
      </div>

      {/* Modales - Fuera del flujo para evitar problemas de z-index */}
      <AnimatePresence>
        {showLibrary && (
          <motion.div 
            initial={{ opacity: 0, y: '100%' }} 
            animate={{ opacity: 1, y: 0 }} 
            exit={{ opacity: 0, y: '100%' }} 
            transition={{ type: 'spring', damping: 25, stiffness: 200 }}
            className="fixed inset-0 z-[200] h-[100dvh] overflow-hidden glass-card p-0 border-accent/40 shadow-[0_-20px_80px_rgba(0,0,0,0.9)] flex flex-col rounded-t-[2.5rem] md:rounded-3xl md:h-[600px] md:top-1/2 md:left-1/2 md:-translate-x-1/2 md:-translate-y-1/2 md:w-full md:max-w-xl md:inset-auto"
          >
            <div className="p-6 md:p-4 bg-accent/5 border-b border-white/5 flex justify-between items-center sticky top-0 bg-[#0A0A0B]/95 backdrop-blur-md z-10">
                <div className="flex flex-col">
                    <span className="text-[0.65rem] font-black uppercase tracking-[0.2em] text-accent">Biblioteca</span>
                    <span className="text-[0.55rem] text-white/30 uppercase font-bold md:hidden">Selecciona para añadir</span>
                </div>
                <div className="flex gap-2">
                    <button onClick={() => setIsCreatingExercise(true)} className="text-[0.6rem] font-black bg-accent text-black px-4 py-2 rounded-xl hover:bg-white transition-colors cursor-pointer flex items-center gap-2 uppercase">
                        <Sparkles size={12} /> CREAR
                    </button>
                    <button onClick={() => setShowLibrary(false)} className="p-2 text-white/40 bg-white/5 rounded-xl active:bg-white/10">
                        <X size={20} />
                    </button>
                </div>
            </div>
            
            <div className="p-6 md:p-4 overflow-y-auto flex-1 custom-scrollbar">
                {Object.entries(fullLibrary).map(([category, list]) => (
                <div key={category} className="mb-8 last:mb-0">
                    <p className="text-[0.65rem] font-black text-white/20 mb-4 tracking-[0.25em] uppercase border-b border-white/5 pb-2 text-left">{category}</p>
                    <div className="grid grid-cols-1 gap-1.5">
                    {list.map(ex => (
                        <button 
                            key={ex.id} 
                            onClick={() => addExerciseFromLibrary(ex)} 
                            className="text-left px-4 py-4 md:py-3 text-base md:text-sm text-white/60 hover:text-white hover:bg-white/10 rounded-2xl transition-all cursor-pointer flex justify-between items-center group active:bg-accent/10 border border-transparent active:border-accent/20"
                        >
                            <span className="uppercase font-bold tracking-tight">{ex.name}</span>
                            <Plus size={18} className="text-accent md:opacity-0 group-hover:opacity-100" />
                        </button>
                    ))}
                    </div>
                </div>
                ))}
                <div className="h-20 md:hidden" /> {/* Spacer for safe area */}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {isCreatingExercise && (
            <div className="fixed inset-0 z-[210] flex items-end md:items-center justify-center p-0 md:p-6 bg-black/95 backdrop-blur-sm">
                <motion.div 
                    initial={{ opacity: 0, y: 100 }} 
                    animate={{ opacity: 1, y: 0 }} 
                    exit={{ opacity: 0, y: 100 }} 
                    className="w-full max-w-md"
                >
                    <Card className="p-8 md:p-10 border-accent/20 text-left bg-[#0A0A0B] rounded-t-[2.5rem] md:rounded-3xl shadow-[0_-20px_100px_rgba(0,0,0,1)]">
                        <div className="w-12 h-1 bg-white/10 rounded-full mx-auto mb-8 md:hidden" />
                        <h3 className="text-2xl md:text-3xl font-display font-black mb-8 text-accent italic uppercase tracking-tight">Nuevo Ejercicio</h3>
                        <div className="space-y-6 md:space-y-8 text-left">
                            <Input 
                                label="Nombre del ejercicio" 
                                placeholder="Ej: DOMINADAS CON LASTRE" 
                                value={newEx.name} 
                                onChange={(e) => setNewEx({...newEx, name: e.target.value})} 
                                className="h-14 text-lg md:text-base md:h-12"
                            />
                            <div className="space-y-2 text-left">
                                <label className="text-[0.65rem] font-black text-white/30 uppercase tracking-[0.2em] block px-1">Grupo Muscular</label>
                                <select 
                                    className="w-full bg-white/[0.03] border border-white/10 p-4 md:p-3 rounded-2xl text-white outline-none focus:border-accent text-base md:text-sm appearance-none cursor-pointer min-h-[56px] md:min-h-[48px]"
                                    value={newEx.muscle}
                                    onChange={(e) => setNewEx({...newEx, muscle: e.target.value})}
                                >
                                    {['PECHO', 'ESPALDA', 'PIERNAS', 'HOMBROS', 'BRAZOS', 'CORE'].map(m => (
                                        <option key={m} value={m} className="bg-[#0A0A0B] text-white">{m}</option>
                                    ))}
                                </select>
                            </div>
                            <div className="space-y-2 text-left">
                                <label className="text-[0.65rem] font-black text-white/30 uppercase tracking-[0.2em] block px-1">Tipo de Carga</label>
                                <select 
                                    className="w-full bg-white/[0.03] border border-white/10 p-4 md:p-3 rounded-2xl text-white outline-none focus:border-accent text-base md:text-sm appearance-none cursor-pointer min-h-[56px] md:min-h-[48px]"
                                    value={newEx.type}
                                    onChange={(e) => setNewEx({...newEx, type: e.target.value})}
                                >
                                    {['BARRA', 'MANCUERNA', 'MÁQUINA', 'CABLE', 'PESO CORPORAL'].map(t => (
                                        <option key={t} value={t} className="bg-[#0A0A0B] text-white">{t}</option>
                                    ))}
                                </select>
                            </div>
                            <div className="flex flex-col gap-3 pt-6">
                                <Button variant="primary" className="py-5 text-base font-black" onClick={createExercise}>Crear Ejercicio</Button>
                                <Button variant="ghost" className="py-4 text-sm font-bold text-white/40" onClick={() => setIsCreatingExercise(false)}>Volver</Button>
                            </div>
                        </div>
                    </Card>
                </motion.div>
            </div>
        )}
      </AnimatePresence>
    </div>
  );
};

export default WorkoutLogger;
