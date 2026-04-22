import React, { useState, useEffect } from 'react';
import { db, auth } from '../firebase';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { User, Target, HeartPulse, Calendar, Info, Save, Activity, Ruler, Weight } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { Card } from './ui/Card';
import { Button } from './ui/Button';
import { Input } from './ui/Input';
import { Badge } from './ui/Badge';
import { useToast } from './ui/Toast';

const DAYS = [
    { id: 1, label: 'L' },
    { id: 2, label: 'M' },
    { id: 3, label: 'X' },
    { id: 4, label: 'J' },
    { id: 5, label: 'V' },
    { id: 6, label: 'S' },
    { id: 0, label: 'D' },
];

const ProfileView = () => {
  const toast = useToast();
  const [loading, setLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  
  // Perfil Físico
  const [weight, setWeight] = useState('');
  const [height, setHeight] = useState('');
  const [birthDate, setBirthDate] = useState('');
  
  // Objetivos
  const [goal, setGoal] = useState('');
  const [availableDays, setAvailableDays] = useState([]);
  
  // Contexto Médico/Extra
  const [injuries, setInjuries] = useState('');
  const [description, setDescription] = useState('');

  useEffect(() => {
    const fetchProfile = async () => {
      if (!auth.currentUser) return;
      try {
        const docRef = doc(db, 'user_settings', auth.currentUser.uid);
        const snap = await getDoc(docRef);
        if (snap.exists()) {
          const data = snap.data();
          setWeight(data.weight || '');
          setHeight(data.height || '');
          setBirthDate(data.birthDate || '');
          setGoal(data.goal || '');
          setAvailableDays(data.availableDays || []);
          setInjuries(data.injuries || '');
          setDescription(data.description || '');
        }
      } catch (err) {
        console.error("Error al cargar perfil:", err);
      } finally {
        setLoading(false);
      }
    };
    fetchProfile();
  }, []);

  const handleSave = async () => {
    if (!auth.currentUser) return;
    setIsSaving(true);
    try {
      const docRef = doc(db, 'user_settings', auth.currentUser.uid);
      await setDoc(docRef, {
        weight,
        height,
        birthDate,
        goal,
        availableDays,
        injuries,
        description,
        updatedAt: new Date()
      }, { merge: true });
      toast('¡Perfil actualizado con éxito!', 'success');
    } catch (err) {
      console.error("Error al guardar perfil:", err);
      toast('Error al guardar los cambios.', 'error');
    } finally {
      setIsSaving(false);
    }
  };

  const toggleAvailableDay = (dayId) => {
    if (availableDays.includes(dayId)) {
      setAvailableDays(availableDays.filter(id => id !== dayId));
    } else {
      setAvailableDays([...availableDays, dayId]);
    }
  };

  if (loading) return null;

  return (
    <div className="max-w-[1200px] mx-auto px-4 md:px-[5%] py-8 md:py-16 pb-32 text-left">
      <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="mb-8 md:mb-12 text-center md:text-left">
        <div className="flex items-center justify-center md:justify-start gap-2 mb-4">
            <User size={14} className="text-accent" />
            <Badge variant="muted" className="text-[0.55rem] md:text-xs tracking-[0.2em] font-black uppercase">User Context</Badge>
        </div>
        <h1 className="text-4xl md:text-8xl font-display font-black leading-[0.85] tracking-tighter bg-zenith-gradient bg-clip-text text-transparent uppercase py-1">
          MI PERFIL<br/>FITNESS.
        </h1>
        <p className="text-xs md:text-sm text-white/40 mt-4 max-w-lg font-medium leading-relaxed uppercase tracking-widest">
          Define tu estado físico y objetivos para que la IA personalice tu experiencia al máximo.
        </p>
      </motion.div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Columna Izquierda: Datos Físicos */}
        <div className="space-y-6">
          <Card className="p-6 md:p-10 rounded-3xl md:rounded-[2.5rem] border-white/5 bg-white/[0.01]">
            <div className="flex items-center gap-4 mb-8">
              <div className="p-2 bg-accent/10 rounded-xl">
                <Activity size={18} className="text-accent" />
              </div>
              <h2 className="text-sm md:text-lg font-black tracking-[0.2em] uppercase text-white/60">Datos Físicos</h2>
            </div>
            
            <div className="space-y-6">
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <label className="text-[0.65rem] font-black text-white/30 uppercase tracking-[0.2em] block flex items-center gap-2">
                    <Weight size={10} /> Peso (kg)
                  </label>
                  <Input 
                    type="number" 
                    inputMode="decimal"
                    value={weight} 
                    onChange={(e) => setWeight(e.target.value)}
                    className="text-lg font-bold bg-white/[0.02] border-white/10"
                    placeholder="75.0"
                  />
                </div>
                <div className="space-y-2">
                  <label className="text-[0.65rem] font-black text-white/30 uppercase tracking-[0.2em] block flex items-center gap-2">
                    <Ruler size={10} /> Altura (cm)
                  </label>
                  <Input 
                    type="number" 
                    inputMode="numeric"
                    value={height} 
                    onChange={(e) => setHeight(e.target.value)}
                    className="text-lg font-bold bg-white/[0.02] border-white/10"
                    placeholder="180"
                  />
                </div>
              </div>
              
              <div className="space-y-2">
                <label className="text-[0.65rem] font-black text-white/30 uppercase tracking-[0.2em] block flex items-center gap-2">
                  <Calendar size={10} /> Fecha de Nacimiento
                </label>
                <Input 
                  type="date" 
                  value={birthDate} 
                  onChange={(e) => setBirthDate(e.target.value)}
                  className="text-lg font-bold bg-white/[0.02] border-white/10"
                />
              </div>
            </div>
          </Card>

          <Card className="p-6 md:p-10 rounded-3xl md:rounded-[2.5rem] border-white/5 bg-white/[0.01]">
            <div className="flex items-center gap-4 mb-8">
              <div className="p-2 bg-accent/10 rounded-xl">
                <Target size={18} className="text-accent" />
              </div>
              <h2 className="text-sm md:text-lg font-black tracking-[0.2em] uppercase text-white/60">Objetivos</h2>
            </div>
            
            <div className="space-y-6">
              <div className="space-y-2">
                <label className="text-[0.65rem] font-black text-white/30 uppercase tracking-[0.2em] block">
                  Meta Principal
                </label>
                <select
                  value={goal}
                  onChange={(e) => setGoal(e.target.value)}
                  className="w-full h-12 px-4 rounded-xl bg-white/[0.02] border border-white/10 text-white focus:border-accent outline-none appearance-none font-bold"
                >
                  <option value="" disabled className="bg-zinc-900 text-white/50">¿Qué buscas conseguir?</option>
                  <option value="Hipertrofia" className="bg-zinc-900 text-white">Hipertrofia (Ganar Músculo)</option>
                  <option value="Fuerza" className="bg-zinc-900 text-white">Fuerza Máxima</option>
                  <option value="Perdida de Grasa" className="bg-zinc-900 text-white">Pérdida de Grasa / Definición</option>
                  <option value="Mantenimiento" className="bg-zinc-900 text-white">Mantenimiento y Salud</option>
                  <option value="Rendimiento" className="bg-zinc-900 text-white">Rendimiento Deportivo</option>
                </select>
              </div>

              <div className="space-y-4">
                <label className="text-[0.65rem] font-black text-white/30 uppercase tracking-[0.2em] block">
                  Días Disponibles para Entrenar
                </label>
                <div className="flex justify-between gap-1">
                  {DAYS.map(day => (
                      <button
                          key={day.id}
                          onClick={() => toggleAvailableDay(day.id)}
                          className={`flex-1 aspect-square rounded-xl text-[0.65rem] font-black transition-all border ${
                              availableDays.includes(day.id)
                                  ? 'bg-accent border-accent text-black shadow-[0_0_15px_rgba(var(--accent-rgb),0.3)]'
                                  : 'bg-white/5 border-white/10 text-white/40 hover:bg-white/10'
                          }`}
                      >
                          {day.label}
                      </button>
                  ))}
                </div>
              </div>
            </div>
          </Card>
        </div>

        {/* Columna Derecha: Contexto Médico y Extra */}
        <div className="space-y-6">
          <Card className="p-6 md:p-10 rounded-3xl md:rounded-[2.5rem] border-white/5 bg-white/[0.01] h-full flex flex-col">
            <div className="flex items-center gap-4 mb-8">
              <div className="p-2 bg-accent/10 rounded-xl">
                <HeartPulse size={18} className="text-accent" />
              </div>
              <h2 className="text-sm md:text-lg font-black tracking-[0.2em] uppercase text-white/60">Salud y Contexto</h2>
            </div>
            
            <div className="space-y-8 flex-1">
              <div className="space-y-2">
                <label className="text-[0.65rem] font-black text-white/30 uppercase tracking-[0.2em] block">
                  Lesiones o Limitaciones
                </label>
                <textarea 
                  value={injuries} 
                  onChange={(e) => setInjuries(e.target.value)}
                  placeholder="Ej: Problemas de manguito rotador, hernia discal L5-S1, molestia en rodilla..."
                  className="w-full min-h-[120px] p-4 rounded-2xl bg-white/[0.02] border border-white/10 text-white text-sm focus:border-accent outline-none resize-none"
                />
              </div>

              <div className="space-y-2">
                <label className="text-[0.65rem] font-black text-white/30 uppercase tracking-[0.2em] block flex items-center gap-2">
                  <Info size={12} /> Descripción / Notas IA
                </label>
                <textarea 
                  value={description} 
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Cualquier otra cosa que deba saber la IA para ayudarte mejor..."
                  className="w-full min-h-[150px] p-4 rounded-2xl bg-white/[0.02] border border-white/10 text-white text-sm focus:border-accent outline-none resize-none"
                />
              </div>
            </div>

            <Button 
              onClick={handleSave}
              disabled={isSaving}
              className="w-full mt-8 py-5 md:py-6 font-black uppercase tracking-widest bg-accent text-black shadow-[0_10px_30px_rgba(var(--accent-rgb),0.2)]"
              icon={Save}
            >
              {isSaving ? 'Guardando...' : 'Guardar Perfil'}
            </Button>
          </Card>
        </div>
      </div>
    </div>
  );
};

export default ProfileView;
