import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, UploadCloud, FileJson, Copy, Zap, Dumbbell, Sparkles } from 'lucide-react';
import { db, auth } from '../../firebase';
import { collection, query, where, getDocs, addDoc } from 'firebase/firestore';
import { EXERCISES as STATIC_EXERCISES } from '../../db/exercises';
import { Card } from '../ui/Card';
import { Button } from '../ui/Button';
import { Badge } from '../ui/Badge';
import { useToast } from '../ui/Toast';
import { normalizeSet } from '../../utils/setMetrics';
import { resolveExercise, canonicalizeExerciseSnapshot, normalizeExerciseString } from '../../utils/exerciseResolution';
import { validateAndSanitizeRoutine, sanitizeString } from '../../utils/sanitizer';

const EXAMPLE_SINGLE_USE = {
  "name": "PUNTUAL: PECHO Y BÍCEPS",
  "exercises": [
    {
      "name": "PRESS BANCA INCLINADO",
      "muscle": "PECHO",
      "type": "BARRA",
      "sets": [
        { "setType": "W", "weight": 40, "reps": 10, "rpe": 6 },
        { "setKind": "normal", "setType": "R", "weight": 70, "reps": 8, "rpe": 8 },
        {
          "setKind": "dropset",
          "setType": "F",
          "weight": 75,
          "reps": 6,
          "rpe": 10,
          "drops": [
            { "weight": 60, "reps": 8, "rpe": 10 },
            { "weight": 45, "reps": 10, "rpe": 10 }
          ]
        }
      ]
    },
    {
      "name": "CURL BARRA Z",
      "muscle": "BRAZOS",
      "type": "BARRA",
      "sets": [
        { "setKind": "normal", "setType": "R", "weight": 30, "reps": 10, "rpe": 8 },
        { "setKind": "normal", "setType": "R", "weight": 35, "reps": 8, "rpe": 9 }
      ]
    }
  ]
};

const SingleUseImportModal = ({ isOpen, onClose, onStartSingleUseWorkout }) => {
  const toast = useToast();
  const [jsonInput, setJsonInput] = useState('');
  const [error, setError] = useState('');
  const [isProcessing, setIsProcessing] = useState(false);

  if (!isOpen) return null;

  const handlePasteClipboard = async () => {
    try {
      const text = await navigator.clipboard.readText();
      setJsonInput(text);
      setError('');
      toast("Texto pegado desde el portapapeles", 'info');
    } catch (e) {
      console.error(e);
      setError('No se pudo acceder al portapapeles. Pégalo manualmente.');
    }
  };

  const handleLoadExample = () => {
    setJsonInput(JSON.stringify(EXAMPLE_SINGLE_USE, null, 2));
    setError('');
  };

  const handleStartWorkout = async () => {
    setError('');
    if (!jsonInput.trim()) {
      return setError('Por favor, pega el JSON del entrenamiento puntual.');
    }

    setIsProcessing(true);

    try {
      const rawParsed = JSON.parse(jsonInput);

      let workoutName = 'ENTRENO PUNTUAL (1 USO)';
      let rawExercises = [];

      if (Array.isArray(rawParsed)) {
        if (rawParsed[0]?.exercises) {
          workoutName = rawParsed[0].name || workoutName;
          rawExercises = rawParsed[0].exercises;
        } else if (rawParsed[0]?.name && (rawParsed[0]?.sets || rawParsed[0]?.muscle)) {
          rawExercises = rawParsed;
        }
      } else if (rawParsed && typeof rawParsed === 'object') {
        workoutName = rawParsed.name || workoutName;
        rawExercises = rawParsed.exercises || [];
      }

      if (!rawExercises || rawExercises.length === 0) {
        throw new Error('No se encontraron ejercicios válidos en el JSON.');
      }

      const sanitizedRoutine = validateAndSanitizeRoutine({
        name: sanitizeString(workoutName, 100) || 'ENTRENO PUNTUAL (1 USO)',
        exercises: rawExercises
      });

      workoutName = sanitizedRoutine.name;
      rawExercises = sanitizedRoutine.exercises;

      // Register any missing custom exercises in Firestore custom_exercises
      const customIdByName = new Map();
      if (auth.currentUser) {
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
        customEx.forEach(ex => {
          if (ex.exerciseId) knownExerciseKeys.add(ex.exerciseId);
          if (ex.name) {
            knownExerciseKeys.add(ex.name.toUpperCase());
            customIdByName.set(normalizeExerciseString(ex.name), ex.exerciseId || null);
          }
        });

        for (const ex of rawExercises) {
          if (!ex.name && !ex.exerciseId) continue;
          const resolved = resolveExercise(ex);
          // Si es base o alias a base, nunca crearlo en custom_exercises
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

      // Process exercises format with canonical snapshots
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
          sets: (ex.sets || []).map(s => normalizeSet(s))
        };
      });

      const singleUseWorkout = {
        name: workoutName.toUpperCase(),
        exercises: processedExercises
      };

      toast("¡Protocolo puntual de 1 uso cargado!", 'success');
      onStartSingleUseWorkout(singleUseWorkout);
      onClose();
      setJsonInput('');
    } catch (err) {
      console.error("Error al procesar JSON de 1 uso:", err);
      setError(err.message || "El formato JSON no es válido.");
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-[250] flex items-center justify-center p-4 bg-black/90 backdrop-blur-xl">
        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 15 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 15 }}
          className="relative w-full max-w-xl bg-[#09090B] border border-accent/30 rounded-[2rem] p-6 shadow-[0_30px_90px_rgba(0,0,0,0.95)] max-h-[92vh] flex flex-col overflow-hidden text-left"
        >
          {/* Header */}
          <div className="flex items-center justify-between pb-4 border-b border-white/10 shrink-0">
            <div className="flex items-center gap-3">
              <div className="p-3 bg-accent/10 rounded-2xl text-accent border border-accent/20">
                <Zap size={22} fill="currentColor" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-xl font-display font-black uppercase tracking-tight text-white">
                    ENTRENO DE 1 USO
                  </h2>
                  <Badge variant="primary" className="text-[0.55rem] font-black uppercase bg-accent/20 text-accent">
                    PUNTUAL
                  </Badge>
                </div>
                <p className="text-[0.65rem] font-bold text-white/40 uppercase tracking-widest">
                  Sin guardar en tu inventario de rutinas
                </p>
              </div>
            </div>
            <button
              onClick={onClose}
              className="p-2.5 rounded-full bg-white/5 hover:bg-white/10 text-white/40 hover:text-white transition-colors cursor-pointer"
            >
              <X size={20} />
            </button>
          </div>

          {/* Body */}
          <div className="flex-1 overflow-y-auto py-4 space-y-4 custom-scrollbar">
            <div className="flex gap-2">
              <Button
                variant="secondary"
                onClick={handlePasteClipboard}
                icon={Copy}
                className="text-[0.65rem] py-2 px-3 border-white/10 flex-1"
              >
                Pegar Portapapeles
              </Button>
              <Button
                variant="secondary"
                onClick={handleLoadExample}
                icon={FileJson}
                className="text-[0.65rem] py-2 px-3 border-accent/20 text-accent flex-1"
              >
                Cargar Ejemplo
              </Button>
            </div>

            <textarea
              className="w-full bg-white/5 border border-white/10 rounded-2xl p-4 text-white font-mono text-xs focus:outline-none focus:border-accent resize-none min-h-[220px]"
              value={jsonInput}
              onChange={(e) => setJsonInput(e.target.value)}
              placeholder="Pega aquí el JSON del entrenamiento de 1 uso..."
            />

            {error && (
              <p className="text-red-400 text-xs font-bold bg-red-500/10 p-3 rounded-xl border border-red-500/20">
                {error}
              </p>
            )}

            <p className="text-[0.65rem] font-bold text-white/40 uppercase tracking-wider bg-white/[0.02] p-3 rounded-xl border border-white/5">
              💡 Este entrenamiento se iniciará directamente en el logger. Al finalizar y guardar, quedará registrado en tu Historial sin ensuciar tus rutinas guardadas.
            </p>
          </div>

          {/* Footer Actions */}
          <div className="pt-4 border-t border-white/10 flex justify-end gap-3 shrink-0">
            <Button variant="ghost" onClick={onClose} className="px-5 py-3 text-xs font-black uppercase text-white/40">
              CANCELAR
            </Button>
            <Button
              onClick={handleStartWorkout}
              disabled={isProcessing}
              className="px-6 py-3.5 bg-accent text-black font-black text-xs uppercase tracking-widest shadow-[0_10px_30px_rgba(var(--accent-rgb),0.3)]"
              icon={UploadCloud}
            >
              {isProcessing ? 'PROCESANDO...' : 'INICIAR (1 USO)'}
            </Button>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
};

export default SingleUseImportModal;
