import React, { useState } from 'react';
import { Save, ChevronLeft, Activity, Calendar, Footprints, Heart, Flame, Clock, Route } from 'lucide-react';
import { motion } from 'framer-motion';
import { db, auth } from '../firebase';
import { collection, addDoc, serverTimestamp, doc, updateDoc } from 'firebase/firestore';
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

const CardioLogger = ({ onBack, editData = null }) => {
    const toast = useToast();
    const [isSaving, setIsSaving] = useState(false);

    const [type, setType] = useState(editData?.cardioStats?.type || 'Correr');
    const [duration, setDuration] = useState(editData?.cardioStats?.duration || '');
    const [distance, setDistance] = useState(editData?.cardioStats?.distance || '');
    const [calories, setCalories] = useState(editData?.cardioStats?.calories || '');
    const [heartRate, setHeartRate] = useState(editData?.cardioStats?.heartRate || '');
    const [steps, setSteps] = useState(editData?.cardioStats?.steps || '');
    const [notes, setNotes] = useState(editData?.notes || '');

    const displayDate = editData?.createdAt 
        ? (editData.createdAt instanceof Date ? editData.createdAt : editData.createdAt.toDate()).toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' }).toUpperCase()
        : new Date().toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' }).toUpperCase();

    const handleSave = async () => {
        if (!duration || !type) {
            toast("Debes ingresar el tipo y la duración al menos", 'warning');
            return;
        }

        setIsSaving(true);
        const dataToSave = {
            userId: auth.currentUser.uid,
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
            },
            updatedAt: serverTimestamp()
        };

        try {
            if (editData?.id) {
                await updateDoc(doc(db, 'workouts', editData.id), dataToSave);
            } else {
                dataToSave.createdAt = serverTimestamp();
                await addDoc(collection(db, 'workouts'), dataToSave);
            }
            toast("Sesión de cardio guardada", 'success');
            if (onBack) onBack();
        } catch (err) {
            console.error(err);
            toast("Error al guardar la sesión", 'error');
        } finally {
            setIsSaving(false);
        }
    };

    return (
        <div className="max-w-[850px] mx-auto px-4 md:px-[5%] py-4 md:py-12 select-none">
            <div className="flex items-center justify-between mb-6 md:mb-12">
                <Button variant="ghost" onClick={onBack} className="px-3 md:px-0 text-white/40 hover:text-white" icon={ChevronLeft}>
                    <span className="text-[0.65rem] font-black tracking-widest uppercase">{editData ? 'CANCELAR' : 'VOLVER'}</span>
                </Button>
                <Badge variant="muted" className="text-[0.5rem] font-black tracking-[0.15em] border-accent/20 text-accent/80">
                    CARDIO
                </Badge>
            </div>

            <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="mb-8 md:mb-16 text-center relative">
                <div className="hidden md:flex items-center justify-center gap-2 mb-4">
                    <Activity size={14} className="text-accent" />
                    <Badge variant="muted" className="text-[0.55rem] md:text-xs tracking-widest">{editData ? 'EDITAR CARDIO' : 'NUEVA SESIÓN DE CARDIO'}</Badge>
                </div>
                <h1 className="text-4xl md:text-7xl font-display font-black bg-zenith-gradient bg-clip-text text-transparent uppercase tracking-tighter py-1 leading-[0.9] min-h-[1.1em]">
                    {displayDate}
                </h1>
            </motion.div>

            <Card className="p-6 md:p-8 bg-white/[0.01] border-white/5 space-y-8 mb-24 md:mb-0">
                <div className="space-y-4">
                    <label className="text-xs font-black text-white/40 uppercase tracking-widest">Tipo de Cardio</label>
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                        {CARDIO_TYPES.map(t => (
                            <div 
                                key={t.id} 
                                onClick={() => setType(t.id)}
                                className={`flex flex-col items-center gap-2 p-4 rounded-2xl border transition-all cursor-pointer ${type === t.id ? 'bg-accent/10 border-accent/40 text-accent' : 'bg-white/5 border-white/5 text-white/40 hover:bg-white/10'}`}
                            >
                                <t.icon size={20} />
                                <span className="text-xs font-bold">{t.label}</span>
                            </div>
                        ))}
                    </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <div className="space-y-2">
                        <label className="text-xs font-black text-white/40 uppercase tracking-widest flex items-center gap-2"><Clock size={12}/> Duración (minutos) *</label>
                        <input 
                            type="number" 
                            className="zenith-input w-full text-xl py-4" 
                            placeholder="ej. 30" 
                            value={duration}
                            onChange={(e) => setDuration(e.target.value)}
                        />
                    </div>
                    <div className="space-y-2">
                        <label className="text-xs font-black text-white/40 uppercase tracking-widest flex items-center gap-2"><Route size={12}/> Distancia (km)</label>
                        <input 
                            type="number" 
                            className="zenith-input w-full text-xl py-4" 
                            placeholder="ej. 5.5" 
                            value={distance}
                            onChange={(e) => setDistance(e.target.value)}
                        />
                    </div>
                    <div className="space-y-2">
                        <label className="text-xs font-black text-white/40 uppercase tracking-widest flex items-center gap-2"><Flame size={12}/> Calorías</label>
                        <input 
                            type="number" 
                            className="zenith-input w-full text-xl py-4" 
                            placeholder="ej. 300" 
                            value={calories}
                            onChange={(e) => setCalories(e.target.value)}
                        />
                    </div>
                    <div className="space-y-2">
                        <label className="text-xs font-black text-white/40 uppercase tracking-widest flex items-center gap-2"><Heart size={12}/> Frec. Cardíaca Media</label>
                        <input 
                            type="number" 
                            className="zenith-input w-full text-xl py-4" 
                            placeholder="ej. 135" 
                            value={heartRate}
                            onChange={(e) => setHeartRate(e.target.value)}
                        />
                    </div>
                    <div className="space-y-2 md:col-span-2">
                        <label className="text-xs font-black text-white/40 uppercase tracking-widest flex items-center gap-2"><Footprints size={12}/> Pasos</label>
                        <input 
                            type="number" 
                            className="zenith-input w-full text-xl py-4" 
                            placeholder="ej. 6000" 
                            value={steps}
                            onChange={(e) => setSteps(e.target.value)}
                        />
                    </div>
                    <div className="space-y-2 md:col-span-2">
                        <label className="text-xs font-black text-white/40 uppercase tracking-widest flex items-center gap-2">Notas</label>
                        <textarea 
                            className="zenith-input w-full resize-none min-h-[100px]" 
                            placeholder="Sensaciones, terreno, clima..."
                            value={notes}
                            onChange={(e) => setNotes(e.target.value)}
                        />
                    </div>
                </div>
            </Card>

            <div className="fixed bottom-6 left-4 right-4 p-2 bg-black/80 backdrop-blur-2xl border border-white/10 rounded-[2rem] shadow-[0_10px_40px_rgba(0,0,0,0.5)] z-[100] md:relative md:bg-transparent md:border-none md:p-0 md:mt-8 md:shadow-none">
                <Button onClick={handleSave} disabled={isSaving || !duration || !type} className="w-full py-4 rounded-2xl md:rounded-3xl font-black bg-accent text-black shadow-[0_10px_30px_rgba(var(--accent-rgb),0.2)] md:shadow-none transition-all md:py-6" icon={Save}>
                    <span className="text-[0.65rem] md:text-xs font-black tracking-widest uppercase">{isSaving ? '...' : (editData ? 'ACTUALIZAR' : 'GUARDAR SESIÓN')}</span>
                </Button>
            </div>
        </div>
    );
};

export default CardioLogger;
