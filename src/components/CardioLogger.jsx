import React, { useState } from 'react';
import { toSentenceCase } from '../utils/formatText';
import { Save, ChevronLeft, Activity, Calendar, Footprints, Heart, Flame, Clock, Route } from 'lucide-react';
import { motion } from 'framer-motion';
import { db } from '../firebase';
import { authSession } from '../data/session';
import { API_CARDIO_MAX_DURATION_MINUTES } from '../data/api/mappers';
import { isApiMode } from '../data/source';
import { updateCardioWorkout } from '../data/repos/workouts';
import { serverTimestamp, doc, updateDoc } from 'firebase/firestore';
import { newWorkoutId, saveNewWorkout, settleOrQueue } from '../utils/workoutPersistence';
import { useToast } from './ui/Toast';
import { Card } from './ui/Card';
import { Button } from './ui/Button';
import { Badge } from './ui/Badge';

const CARDIO_TYPES = [
    { id: 'Cinta', label: 'Cinta', icon: Activity },
    { id: 'Correr', label: 'Correr', icon: Route },
    { id: 'Ciclismo', label: 'Ciclismo', icon: Activity },
    { id: 'Bici Estática', label: 'Bici Estática', icon: Activity },
    { id: 'Remo', label: 'Remo', icon: Activity },
    { id: 'Elíptica', label: 'Elíptica', icon: Activity },
    { id: 'Caminar', label: 'Caminar', icon: Footprints },
    { id: 'Otro', label: 'Otro', icon: Activity }
];

// Rangos válidos por campo; opcional = puede quedar vacío.
const FIELD_RULES = {
    duration: { label: 'La duración', min: 1, max: 1440, unit: 'min', optional: false },
    distance: { label: 'La distancia', min: 0, max: 500, unit: 'km', optional: true },
    calories: { label: 'Las calorías', min: 0, max: 10000, unit: 'kcal', optional: true },
    heartRate: { label: 'La frecuencia cardíaca', min: 30, max: 250, unit: 'lpm', optional: true },
    steps: { label: 'Los pasos', min: 0, max: 200000, unit: 'pasos', optional: true },
};

const validateCardioFields = (values, durationMax) => {
    const errors = {};
    for (const [key, rule] of Object.entries(FIELD_RULES)) {
        const max = key === 'duration' ? durationMax : rule.max;
        const raw = String(values[key] ?? '').trim();
        if (raw === '') {
            if (!rule.optional) errors[key] = `${rule.label} es obligatoria`;
            continue;
        }
        const num = Number(raw);
        if (!Number.isFinite(num) || num < rule.min || num > max) {
            errors[key] = `${rule.label} debe estar entre ${rule.min} y ${max} ${rule.unit}`;
        }
    }
    return errors;
};

const FieldError = ({ message }) => (message ? <p role="alert" className="text-xs text-red-400">{message}</p> : null);

const CardioLogger = ({ onBack, editData = null }) => {
    const toast = useToast();
    const [isSaving, setIsSaving] = useState(false);
    const [apiForm] = useState(() => isApiMode()
        ? { base: editData, clientId: editData?.id ? null : newWorkoutId() }
        : null);
    const durationMax = apiForm ? API_CARDIO_MAX_DURATION_MINUTES : FIELD_RULES.duration.max;

    const [type, setType] = useState(editData?.cardioStats?.type || 'Correr');
    const [duration, setDuration] = useState(editData?.cardioStats?.duration || '');
    const [distance, setDistance] = useState(editData?.cardioStats?.distance || '');
    const [calories, setCalories] = useState(editData?.cardioStats?.calories || '');
    const [heartRate, setHeartRate] = useState(editData?.cardioStats?.heartRate || '');
    const [steps, setSteps] = useState(editData?.cardioStats?.steps || '');
    const [errors, setErrors] = useState({});
    const [notes, setNotes] = useState(editData?.notes || '');

    const displayDate = editData?.createdAt 
        ? (editData.createdAt instanceof Date ? editData.createdAt : editData.createdAt.toDate()).toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' }).toUpperCase()
        : new Date().toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' }).toUpperCase();

    const handleSave = async () => {
        if (isSaving || !authSession.currentUser) return;
        if (!duration || !type) {
            toast("Debes ingresar el tipo y la duración al menos", 'warning');
            return;
        }
        const fieldErrors = validateCardioFields({ duration, distance, calories, heartRate, steps }, durationMax);
        setErrors(fieldErrors);
        if (Object.keys(fieldErrors).length > 0) return;

        setIsSaving(true);
        const dataToSave = {
            userId: authSession.currentUser.uid,
            name: `Cardio: ${type}`,
            sessionType: 'cardio',
            startTime: editData?.startTime || null,
            endTime: editData?.endTime || null,
            notes: notes || null,
            cardioStats: {
                type,
                duration: Number(duration),
                distance: distance ? Number(distance) : null,
                calories: calories ? Number(calories) : null,
                heartRate: heartRate ? Number(heartRate) : null,
                steps: steps ? Number(steps) : null,
            }
        };

        try {
            const result = editData?.id
                ? await updateCardioWorkout(editData.id, dataToSave, () => settleOrQueue(updateDoc(doc(db, 'workouts', editData.id), { ...dataToSave, updatedAt: serverTimestamp() })), apiForm?.base)
                : await saveNewWorkout({ id: apiForm?.clientId ?? newWorkoutId(), userId: dataToSave.userId, kind: 'cardio', data: dataToSave, sessionDate: new Date() });
            if (result === 'queued') toast('Guardado en el dispositivo. Se sincronizará al recuperar la conexión.', 'info');
            else toast("Sesión de cardio guardada", 'success');
            if (onBack) onBack();
        } catch (err) {
            console.error(err);
            toast(apiForm && editData?.id && err?.status === 409
                ? 'La sesión de cardio cambió en otro dispositivo. Recarga la página y vuelve a intentarlo.'
                : 'Error al guardar la sesión', 'error');
        } finally {
            setIsSaving(false);
        }
    };

    return (
        <div className="max-w-[850px] mx-auto px-4 md:px-8 py-4 md:py-12 select-none">
            <div className="flex items-center justify-between mb-6 md:mb-12">
                <Button variant="ghost" onClick={onBack} className="px-3 md:px-0 text-ink-2 hover:text-white" icon={ChevronLeft}>
                    <span className="text-xs font-semibold ">{editData ? 'Cancelar' : 'Volver'}</span>
                </Button>
                <Badge variant="muted" className="text-xs font-semibold border-accent/20 text-accent/80">
                    Cardio
                </Badge>
            </div>

            <motion.div className="mb-5 md:mb-8 text-center relative">
                <div className="hidden md:flex items-center justify-center gap-2 mb-4">
                    <Activity size={14} className="text-accent" />
                    <Badge variant="muted" className="text-xs ">{editData ? 'EDITAR CARDIO' : 'NUEVA SESIÓN DE CARDIO'}</Badge>
                </div>
                <h1 className="text-2xl md:text-4xl font-display font-bold tracking-tight text-white">
                    {toSentenceCase(displayDate)}
                </h1>
            </motion.div>

            <Card className="p-4 md:p-6 bg-surface border-line space-y-8 mb-24 md:mb-0">
                <div className="space-y-4">
                    <label className="text-xs font-semibold text-ink-2 ">Tipo de Cardio</label>
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                        {CARDIO_TYPES.map(t => (
                            <div 
                                key={t.id} 
                                onClick={() => setType(t.id)}
                                className={`flex flex-col items-center gap-2 p-4 rounded-2xl border transition-all cursor-pointer ${type === t.id ? 'bg-accent/10 border-accent/40 text-accent' : 'bg-surface-2 border-line text-ink-2 hover:bg-surface-3'}`}
                            >
                                <t.icon size={20} />
                                <span className="text-xs font-bold">{t.label}</span>
                            </div>
                        ))}
                    </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <div className="space-y-2">
                        <label className="text-xs font-semibold text-ink-2 flex items-center gap-2"><Clock size={12}/> Duración (minutos) *</label>
                        <input 
                            type="number" 
                            className="zenith-input w-full text-xl py-4" 
                            placeholder="ej. 30" 
                            value={duration}
                            max={apiForm ? durationMax : undefined}
                            onChange={(e) => { setDuration(e.target.value); setErrors((prev) => ({ ...prev, duration: undefined })); }}
                            aria-invalid={!!errors.duration}
                        />
                        <FieldError message={errors.duration} />
                    </div>
                    <div className="space-y-2">
                        <label className="text-xs font-semibold text-ink-2 flex items-center gap-2"><Route size={12}/> Distancia (km)</label>
                        <input 
                            type="number" 
                            className="zenith-input w-full text-xl py-4" 
                            placeholder="ej. 5.5" 
                            value={distance}
                            onChange={(e) => { setDistance(e.target.value); setErrors((prev) => ({ ...prev, distance: undefined })); }}
                            aria-invalid={!!errors.distance}
                        />
                        <FieldError message={errors.distance} />
                    </div>
                    <div className="space-y-2">
                        <label className="text-xs font-semibold text-ink-2 flex items-center gap-2"><Flame size={12}/> Calorías</label>
                        <input 
                            type="number" 
                            className="zenith-input w-full text-xl py-4" 
                            placeholder="ej. 300" 
                            value={calories}
                            onChange={(e) => { setCalories(e.target.value); setErrors((prev) => ({ ...prev, calories: undefined })); }}
                            aria-invalid={!!errors.calories}
                        />
                        <FieldError message={errors.calories} />
                    </div>
                    <div className="space-y-2">
                        <label className="text-xs font-semibold text-ink-2 flex items-center gap-2"><Heart size={12}/> Frec. Cardíaca Media</label>
                        <input 
                            type="number" 
                            className="zenith-input w-full text-xl py-4" 
                            placeholder="ej. 135" 
                            value={heartRate}
                            onChange={(e) => { setHeartRate(e.target.value); setErrors((prev) => ({ ...prev, heartRate: undefined })); }}
                            aria-invalid={!!errors.heartRate}
                        />
                        <FieldError message={errors.heartRate} />
                    </div>
                    <div className="space-y-2 md:col-span-2">
                        <label className="text-xs font-semibold text-ink-2 flex items-center gap-2"><Footprints size={12}/> Pasos</label>
                        <input 
                            type="number" 
                            className="zenith-input w-full text-xl py-4" 
                            placeholder="ej. 6000" 
                            value={steps}
                            onChange={(e) => { setSteps(e.target.value); setErrors((prev) => ({ ...prev, steps: undefined })); }}
                            aria-invalid={!!errors.steps}
                        />
                        <FieldError message={errors.steps} />
                    </div>
                    <div className="space-y-2 md:col-span-2">
                        <label className="text-xs font-semibold text-ink-2 flex items-center gap-2">Notas</label>
                        <textarea 
                            className="zenith-input w-full resize-none min-h-[100px]" 
                            placeholder="Sensaciones, terreno, clima..."
                            value={notes}
                            onChange={(e) => setNotes(e.target.value)}
                        />
                    </div>
                </div>
            </Card>

            <div className="bottom-dock p-3 md:relative md:bg-transparent md:border-none md:p-0 md:mt-8 md:shadow-none">
                <Button onClick={handleSave} disabled={isSaving || !duration || !type} className="w-full py-4 rounded-2xl font-semibold bg-accent text-black md:shadow-none transition-all md:py-6" icon={Save}>
                    <span className="text-xs font-semibold ">{isSaving ? '...' : (editData ? 'Actualizar' : 'Guardar sesión')}</span>
                </Button>
            </div>
        </div>
    );
};

export default CardioLogger;
