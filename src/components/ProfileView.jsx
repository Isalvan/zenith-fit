import React, { useState, useEffect } from 'react';
import { db, auth } from '../firebase';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { User, Target, HeartPulse, Calendar, Info, Save, Activity, Ruler, Weight, Plus, Scale, ChevronRight, PieChart, Download } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { Card } from './ui/Card';
import { Button } from './ui/Button';
import { Input } from './ui/Input';
import { Badge } from './ui/Badge';
import { useToast } from './ui/Toast';
import { useWeightLog, toDateId } from '../hooks/useWeightLog';
import LogWeightModal from './weight/LogWeightModal';

const DAYS = [
    { id: 1, label: 'L' },
    { id: 2, label: 'M' },
    { id: 3, label: 'X' },
    { id: 4, label: 'J' },
    { id: 5, label: 'V' },
    { id: 6, label: 'S' },
    { id: 0, label: 'D' },
];

const ProfileView = ({ onNavigate }) => {
  const toast = useToast();
  const [loading, setLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  
  // Perfil Físico
  const [legacyWeight, setLegacyWeight] = useState('');
  const [height, setHeight] = useState('');
  const [birthDate, setBirthDate] = useState('');
  const [targetWeight, setTargetWeight] = useState('');

  // Weight log
  const { latest: latestWeight, daysSinceLast, upsertEntry, totalEntries } = useWeightLog();
  const [weightModalOpen, setWeightModalOpen] = useState(false);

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
          setLegacyWeight(data.weight || '');
          setHeight(data.height || '');
          setBirthDate(data.birthDate || '');
          setTargetWeight(data.targetWeight || '');
          setGoal(data.goal || '');
          setAvailableDays(data.availableDays || []);
          setInjuries(data.injuries || '');
          setDescription(data.description || '');
          const scale = data.effortScale || 'RPE';
          setEffortScale(scale);
          localStorage.setItem('zenith_effort_scale', scale);
        }
      } catch (err) {
        console.error("Error al cargar perfil:", err);
      } finally {
        setLoading(false);
      }
    };
    fetchProfile();
  }, []);

  // Escala de esfuerzo (RPE vs RIR)
  const [effortScale, setEffortScale] = useState(() => localStorage.getItem('zenith_effort_scale') || 'RPE');

  const handleSave = async () => {
    if (!auth.currentUser) return;
    setIsSaving(true);
    try {
      const docRef = doc(db, 'user_settings', auth.currentUser.uid);
      await setDoc(docRef, {
        height,
        birthDate,
        targetWeight: targetWeight === '' ? null : Number(targetWeight),
        goal,
        availableDays,
        weeklyTarget: availableDays.length,
        injuries,
        description,
        effortScale,
        updatedAt: new Date()
      }, { merge: true });

      localStorage.setItem('zenith_effort_scale', effortScale);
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
    <div className="max-w-[1200px] mx-auto px-4 md:px-[5%] pt-8 pb-32 md:pt-16 md:pb-40 text-left">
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
              {/* Weight summary block (replaces input — value lives in WeightView) */}
              <div className="space-y-2">
                <label className="text-[0.65rem] font-black text-white/30 uppercase tracking-[0.2em] block flex items-center gap-2">
                  <Weight size={10} /> Peso actual
                </label>
                <div className="rounded-2xl bg-white/[0.02] border border-white/10 p-5 flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    {latestWeight ? (
                      <>
                        <p className="text-3xl md:text-4xl font-display font-black italic leading-none bg-zenith-gradient bg-clip-text text-transparent">
                          {latestWeight.weight.toFixed(1)}
                          <span className="text-base font-sans text-white/20 not-italic ml-1">kg</span>
                        </p>
                        <p className="text-[0.6rem] font-black text-white/30 uppercase tracking-widest mt-2">
                          hace {daysSinceLast} {daysSinceLast === 1 ? 'día' : 'días'} · {totalEntries} {totalEntries === 1 ? 'registro' : 'registros'}
                        </p>
                      </>
                    ) : legacyWeight ? (
                      <>
                        <p className="text-2xl md:text-3xl font-display font-black italic leading-none text-white/40">
                          {legacyWeight}
                          <span className="text-sm font-sans text-white/20 not-italic ml-1">kg</span>
                        </p>
                        <p className="text-[0.6rem] font-black text-orange-400 uppercase tracking-widest mt-2">
                          Sin registros — importa el valor actual
                        </p>
                      </>
                    ) : (
                      <>
                        <p className="text-2xl font-display font-black italic leading-none text-white/20">
                          —
                        </p>
                        <p className="text-[0.6rem] font-black text-white/30 uppercase tracking-widest mt-2">
                          Sin registros aún
                        </p>
                      </>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setWeightModalOpen(true)}
                    className="flex-shrink-0 px-4 py-3 rounded-xl bg-accent/10 border border-accent/20 text-accent text-[0.6rem] font-black uppercase tracking-widest hover:bg-accent/20 transition-all flex items-center gap-2"
                  >
                    <Plus size={12} />
                    {latestWeight ? 'Nuevo' : 'Registrar'}
                  </button>
                </div>
                {!latestWeight && legacyWeight && (
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await upsertEntry({
                          date: toDateId(new Date()),
                          weight: Number(legacyWeight),
                          note: 'Importado del perfil',
                        });
                        toast('Importado como primer registro', 'success');
                      } catch (err) {
                        console.error(err);
                        toast('Error al importar', 'error');
                      }
                    }}
                    className="w-full mt-2 py-3 rounded-xl bg-orange-500/10 border border-orange-500/20 text-orange-400 text-[0.6rem] font-black uppercase tracking-widest hover:bg-orange-500/20 transition-all flex items-center justify-center gap-2"
                  >
                    <Scale size={12} />
                    Importar {legacyWeight} kg como primer registro
                  </button>
                )}
              </div>

              <div className="grid grid-cols-2 gap-4">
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
                <div className="space-y-2">
                  <label className="text-[0.65rem] font-black text-white/30 uppercase tracking-[0.2em] block flex items-center gap-2">
                    <Target size={10} /> Objetivo (kg)
                  </label>
                  <Input
                    type="number"
                    inputMode="decimal"
                    step="0.1"
                    value={targetWeight}
                    onChange={(e) => setTargetWeight(e.target.value)}
                    className="text-lg font-bold bg-white/[0.02] border-white/10"
                    placeholder="—"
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

          <LogWeightModal
            isOpen={weightModalOpen}
            onClose={() => setWeightModalOpen(false)}
            onSave={upsertEntry}
            lastEntry={latestWeight}
          />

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

              <div className="space-y-2">
                <label className="text-[0.65rem] font-black text-white/30 uppercase tracking-[0.2em] block">
                  Escala de Esfuerzo Preferida
                </label>
                <div className="flex bg-white/5 p-1 rounded-xl gap-1">
                  <button
                    type="button"
                    onClick={() => setEffortScale('RPE')}
                    className={`flex-1 py-2.5 rounded-lg text-xs font-black uppercase tracking-wider transition-all ${
                      effortScale === 'RPE' 
                        ? 'bg-accent text-black shadow-[0_0_15px_rgba(var(--accent-rgb),0.3)]' 
                        : 'text-white/40 hover:text-white'
                    }`}
                  >
                    RPE (Rate of Perceived Exertion)
                  </button>
                  <button
                    type="button"
                    onClick={() => setEffortScale('RIR')}
                    className={`flex-1 py-2.5 rounded-lg text-xs font-black uppercase tracking-wider transition-all ${
                      effortScale === 'RIR' 
                        ? 'bg-accent text-black shadow-[0_0_15px_rgba(var(--accent-rgb),0.3)]' 
                        : 'text-white/40 hover:text-white'
                    }`}
                  >
                    RIR (Reps In Reserve)
                  </button>
                </div>
                <p className="text-[0.6rem] text-white/30 tracking-wide font-medium mt-1">
                  {effortScale === 'RPE' 
                    ? 'RPE 10 = fallo muscular, RPE 9 = 1 rep de reserva, RPE 8 = 2 reps de reserva.' 
                    : 'RIR 0 = fallo muscular, RIR 1 = 1 rep de reserva, RIR 2 = 2 reps de reserva.'}
                </p>
              </div>

              <div className="space-y-4">
                <div className="flex justify-between items-center">
                  <label className="text-[0.65rem] font-black text-white/30 uppercase tracking-[0.2em] block">
                    Días Disponibles para Entrenar
                  </label>
                  <span className="text-xs font-black text-accent uppercase tracking-wider">
                    {availableDays.length} {availableDays.length === 1 ? 'día' : 'días'}/sem
                  </span>
                </div>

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
          <Card className="p-6 md:p-10 rounded-3xl md:rounded-[2.5rem] border-white/5 bg-white/[0.01] flex flex-col">
            <div className="flex items-center gap-4 mb-8">
              <div className="p-2 bg-accent/10 rounded-xl">
                <HeartPulse size={18} className="text-accent" />
              </div>
              <h2 className="text-sm md:text-lg font-black tracking-[0.2em] uppercase text-white/60">Salud y Contexto</h2>
            </div>
            
            <div className="space-y-8">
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

          {/* Tarjeta de Integraciones */}
          <Card className="p-6 md:p-10 rounded-3xl md:rounded-[2.5rem] border-white/5 bg-white/[0.01] flex flex-col">
            <div className="flex items-center gap-4 mb-6">
              <div className="p-2 bg-orange-500/10 rounded-xl">
                <Activity size={18} className="text-orange-500" />
              </div>
              <h2 className="text-sm md:text-lg font-black tracking-[0.2em] uppercase text-white/60">Integraciones</h2>
            </div>
            
            <div className="rounded-2xl bg-white/[0.02] border border-white/10 p-5 flex items-center justify-between gap-4">
              <div className="flex flex-col gap-1">
                <span className="text-sm font-black text-white uppercase tracking-widest flex items-center gap-2">
                  Strava Sync
                </span>
                <span className="text-[0.65rem] font-black text-orange-400 uppercase tracking-widest">
                  Activo (vía Gmail)
                </span>
              </div>
              <div className="p-2 rounded-full bg-accent/20">
                <div className="w-2 h-2 rounded-full bg-accent animate-pulse"></div>
              </div>
            </div>
          </Card>

          {/* Tarjeta de Opciones Avanzadas */}
          <Card className="p-6 md:p-10 rounded-3xl md:rounded-[2.5rem] border-white/5 bg-white/[0.01] flex flex-col mt-6">
            <div className="flex items-center gap-4 mb-6">
              <div className="p-2 bg-blue-500/10 rounded-xl">
                <PieChart size={18} className="text-blue-500" />
              </div>
              <h2 className="text-sm md:text-lg font-black tracking-[0.2em] uppercase text-white/60">Avanzado</h2>
            </div>
            
            <div className="flex flex-col gap-3">
              <button 
                onClick={() => onNavigate && onNavigate('stats')}
                className="w-full flex items-center justify-between p-4 rounded-2xl bg-white/[0.02] border border-white/10 hover:border-white/30 hover:bg-white/5 transition-all cursor-pointer group"
              >
                <div className="flex flex-col text-left gap-1">
                  <span className="text-sm font-black text-white uppercase tracking-widest flex items-center gap-2">
                    <PieChart size={14} className="text-white/40 group-hover:text-accent transition-colors" />
                    Métricas Globales
                  </span>
                  <span className="text-[0.65rem] font-black text-white/40 uppercase tracking-widest">
                    Análisis profundo de progreso
                  </span>
                </div>
                <ChevronRight size={16} className="text-white/20 group-hover:text-accent transition-colors" />
              </button>

              <button 
                onClick={() => onNavigate && onNavigate('export')}
                className="w-full flex items-center justify-between p-4 rounded-2xl bg-white/[0.02] border border-white/10 hover:border-white/30 hover:bg-white/5 transition-all cursor-pointer group"
              >
                <div className="flex flex-col text-left gap-1">
                  <span className="text-sm font-black text-white uppercase tracking-widest flex items-center gap-2">
                    <Download size={14} className="text-white/40 group-hover:text-accent transition-colors" />
                    Exportar / Ajustes
                  </span>
                  <span className="text-[0.65rem] font-black text-white/40 uppercase tracking-widest">
                    Gestión de datos y cuenta
                  </span>
                </div>
                <ChevronRight size={16} className="text-white/20 group-hover:text-accent transition-colors" />
              </button>
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
};

export default ProfileView;
