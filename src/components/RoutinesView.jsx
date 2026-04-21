import React, { useState, useEffect } from 'react';
import { collection, query, where, onSnapshot, addDoc, deleteDoc, doc, getDocs } from 'firebase/firestore';
import { db, auth } from '../firebase';
import { Card } from './ui/Card';
import { Button } from './ui/Button';
import { Badge } from './ui/Badge';
import { ClipboardList, Plus, Dumbbell, FileJson } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { EXERCISES as STATIC_EXERCISES } from '../db/exercises';

// Components
import JsonImportExportModal from './routines/JsonImportExportModal';
import WeeklyPlanner from './routines/WeeklyPlanner';
import RoutineCard from './routines/RoutineCard';

const RoutinesView = ({ onStartRoutine, onEditRoutine }) => {
  const [routines, setRoutines] = useState([]);
  const [loading, setLoading] = useState(true);
  const [isCreating, setIsCreating] = useState(false);
  const [newRoutineName, setNewRoutineName] = useState('');
  const [showJsonModal, setShowJsonModal] = useState(false);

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
    if (!newRoutineName.trim()) return;
    
    try {
      const docRef = await addDoc(collection(db, 'routines'), {
        userId: auth.currentUser.uid,
        name: newRoutineName,
        exercises: [],
        createdAt: new Date()
      });
      setNewRoutineName('');
      setIsCreating(false);
      onEditRoutine({ id: docRef.id, name: newRoutineName, exercises: [] });
    } catch (error) {
      console.error("Error creating routine:", error);
    }
  };

  const importRoutinesFromJson = async (parsedRoutines) => {
    if (!auth.currentUser) return;
    
    try {
      // 1. Fetch current custom exercises
      const qCustom = query(collection(db, 'custom_exercises'), where('userId', '==', auth.currentUser.uid));
      const snap = await getDocs(qCustom);
      const customEx = snap.docs.map(d => d.data());

      // 2. Build a Set of all known exercise names (uppercase for normalization)
      const knownExerciseNames = new Set();
      
      // Add static exercises
      Object.values(STATIC_EXERCISES).flat().forEach(ex => {
        knownExerciseNames.add(ex.name.toUpperCase());
      });
      
      // Add custom exercises
      customEx.forEach(ex => {
        if (ex.name) knownExerciseNames.add(ex.name.toUpperCase());
      });

      // 3. Find and create missing exercises
      for (const r of parsedRoutines) {
        if (!r.exercises) continue;
        for (const ex of r.exercises) {
          if (!ex.name) continue;
          
          const normalizedName = ex.name.toUpperCase();
          if (!knownExerciseNames.has(normalizedName)) {
            // It's a new exercise, let's create it
            const newExData = {
              name: normalizedName,
              muscle: ex.muscle || 'OTROS',
              type: ex.type || 'FUERZA',
              userId: auth.currentUser.uid,
              id: `custom-${Date.now()}-${Math.floor(Math.random() * 1000)}`
            };
            
            await addDoc(collection(db, 'custom_exercises'), newExData);
            knownExerciseNames.add(normalizedName); // Add to set so we don't duplicate it if it appears again
          }
        }
      }

      // 4. Import the routines
      for (const r of parsedRoutines) {
        if (!r.name) continue;
        
        // Ensure exercise names are stored uppercase to match dictionary
        const processedExercises = (r.exercises || []).map(ex => ({
          ...ex,
          name: ex.name ? ex.name.toUpperCase() : 'UNKNOWN'
        }));

        await addDoc(collection(db, 'routines'), {
          userId: auth.currentUser.uid,
          name: r.name,
          exercises: processedExercises,
          createdAt: new Date()
        });
      }
      alert("Rutinas y ejercicios nuevos importados con éxito.");
    } catch (err) {
      console.error("Error importando rutinas:", err);
      alert("Hubo un error importando las rutinas.");
    }
  };

  const deleteRoutine = async (id) => {
    if(window.confirm('¿Seguro que quieres eliminar esta rutina?')) {
        await deleteDoc(doc(db, 'routines', id));
    }
  };

  if (loading) return null;

  return (
    <div className="max-w-[850px] mx-auto px-4 md:px-[5%] py-8 md:py-16 select-none pb-24 md:pb-8">
      <motion.header 
        initial={{ opacity: 0, y: -10 }}
        animate={{ opacity: 1, y: 0 }}
        className="mb-8 md:mb-12"
      >
        <div className="flex items-center gap-2 mb-4">
            <ClipboardList size={14} className="text-accent" />
            <Badge variant="muted" className="text-[0.55rem] md:text-xs tracking-[0.2em] font-black uppercase">Organización</Badge>
        </div>
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <h1 className="text-5xl md:text-7xl font-display font-black leading-[0.85] tracking-tighter bg-zenith-gradient bg-clip-text text-transparent uppercase py-1">
              PLAN Y RUTINAS
          </h1>
          <Button variant="ghost" onClick={() => setShowJsonModal(true)} icon={FileJson} className="w-fit text-xs border border-white/10 hover:border-accent/40">
            JSON IMPORT/EXPORT
          </Button>
        </div>
      </motion.header>

      <WeeklyPlanner routines={routines} />

      <div className="flex items-center gap-3 mb-6">
        <div className="p-2 bg-accent/10 rounded-xl">
          <Dumbbell size={20} className="text-accent" />
        </div>
        <h2 className="text-xl font-display font-black tracking-tight uppercase">Inventario de Rutinas</h2>
      </div>

      <div className="space-y-4">
        {routines.map(routine => (
          <RoutineCard 
            key={routine.id}
            routine={routine}
            onStart={onStartRoutine}
            onEdit={onEditRoutine}
            onDelete={deleteRoutine}
          />
        ))}

        {routines.length === 0 && !isCreating && (
          <Card className="py-16 text-center border-dashed border-white/5 bg-white/[0.01]">
            <Dumbbell size={48} className="mx-auto mb-4 opacity-20" />
            <p className="text-xs font-black tracking-[0.2em] uppercase text-white/40">No tienes rutinas</p>
            <p className="text-[0.6rem] font-bold text-white/20 uppercase tracking-widest mt-2">Crea una plantilla para empezar más rápido</p>
          </Card>
        )}

        <AnimatePresence>
          {isCreating && (
            <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }}>
              <Card className="p-4 border-accent/20 bg-accent/5">
                <input
                  autoFocus
                  type="text"
                  placeholder="Nombre de la rutina (ej. PUSH DAY)"
                  className="w-full bg-black/50 border border-white/10 p-3 rounded-xl text-white outline-none focus:border-accent mb-3 uppercase tracking-widest font-bold text-sm"
                  value={newRoutineName}
                  onChange={(e) => setNewRoutineName(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && createRoutine()}
                />
                
                <div className="flex gap-2">
                  <Button onClick={createRoutine} className="flex-1 bg-accent text-black font-black uppercase text-xs">Guardar</Button>
                  <Button onClick={() => { setIsCreating(false); setNewRoutineName(''); }} variant="ghost" className="flex-1 uppercase text-xs font-black text-white/40">Cancelar</Button>
                </div>
              </Card>
            </motion.div>
          )}
        </AnimatePresence>

        {!isCreating && (
          <Button 
            onClick={() => setIsCreating(true)} 
            className="w-full py-4 border-dashed border-white/10 text-white/40 hover:text-white hover:border-accent/40" 
            variant="ghost" 
            icon={Plus}
          >
            NUEVA RUTINA
          </Button>
        )}
      </div>

      <JsonImportExportModal 
        isOpen={showJsonModal} 
        onClose={() => setShowJsonModal(false)} 
        routines={routines} 
        onImport={importRoutinesFromJson}
      />
    </div>
  );
};

export default RoutinesView;
