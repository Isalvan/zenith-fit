import React, { useState, useEffect, useMemo } from 'react';
import { db, auth } from '../firebase';
import { collection, query, where, getDocs, orderBy } from 'firebase/firestore';
import { 
  AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, 
  BarChart, Bar, Radar, RadarChart, PolarGrid, PolarAngleAxis
} from 'recharts';
import { Activity, TrendingUp, Trophy, Target, Search, Dumbbell, ChevronRight } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { Card } from './ui/Card';
import { Badge } from './ui/Badge';
import { EXERCISES } from '../db/exercises';

const CustomTooltip = ({ active, payload, label }) => {
  if (active && payload && payload.length) {
    return (
      <div className="bg-background/95 border border-white/10 backdrop-blur-xl p-4 rounded-xl shadow-2xl">
        <p className="text-[0.6rem] font-black text-white/40 mb-1 tracking-widest uppercase">{label}</p>
        <div className="flex flex-col gap-1">
          {payload.map((p, i) => (
            <div key={i} className="flex items-center gap-2">
              <div className="w-2 h-2 rounded-full" style={{ backgroundColor: p.color || p.fill }} />
              <span className="text-sm font-bold text-white">
                {p.value.toLocaleString()} 
                <span className="text-[0.6rem] opacity-40 ml-1 uppercase">{p.name}</span>
              </span>
            </div>
          ))}
        </div>
      </div>
    );
  }
  return null;
};

const StatsView = ({ embed = false, type = "volume" }) => {
  const [workouts, setWorkouts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedExercise, setSelectedExercise] = useState(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [isMounted, setIsMounted] = useState(false);

  useEffect(() => {
    setIsMounted(true);
    const fetchStats = async () => {
      if (!auth.currentUser) return;
      try {
        const q = query(
          collection(db, 'workouts'),
          where('userId', '==', auth.currentUser.uid),
          orderBy('createdAt', 'asc')
        );
        const querySnapshot = await getDocs(q);
        const data = querySnapshot.docs.map(doc => ({
            ...doc.data(),
            createdAt: doc.data().createdAt?.toDate() || new Date()
        }));
        setWorkouts(data);
      } catch (err) {
        console.error(err);
      } finally {
        setLoading(false);
      }
    };
    fetchStats();
  }, []);

  // Extraer todos los ejercicios realizados y sus estadísticas
  const exerciseStats = useMemo(() => {
    const stats = {};
    workouts.forEach(w => {
      w.exercises?.forEach(ex => {
        const name = ex.name.toUpperCase();
        if (!stats[name]) {
          stats[name] = {
            name: ex.name,
            history: [],
            maxWeight: 0,
            totalVolume: 0,
            totalReps: 0,
            muscle: 'Otros'
          };
        }
        
        let sessionMax = 0;
        let sessionVolume = 0;
        ex.sets?.forEach(s => {
          const w_val = Number(s.weight) || 0;
          const r_val = Number(s.reps) || 0;
          if (w_val > sessionMax) sessionMax = w_val;
          if (w_val > stats[name].maxWeight) stats[name].maxWeight = w_val;
          sessionVolume += (w_val * r_val);
          stats[name].totalReps += r_val;
        });
        
        stats[name].totalVolume += sessionVolume;
        stats[name].history.push({
          date: w.createdAt.toLocaleDateString('es-ES', { day: '2-digit', month: '2-digit' }),
          weight: sessionMax,
          volume: sessionVolume
        });
      });
    });
    return stats;
  }, [workouts]);

  const uniqueExercisesList = useMemo(() => {
    return Object.values(exerciseStats)
      .filter(ex => ex.name.toLowerCase().includes(searchTerm.toLowerCase()))
      .sort((a, b) => b.totalVolume - a.totalVolume);
  }, [exerciseStats, searchTerm]);

  // Si no hay ejercicio seleccionado, seleccionar el primero por defecto cuando cargue
  useEffect(() => {
    if (!selectedExercise && uniqueExercisesList.length > 0) {
      setSelectedExercise(uniqueExercisesList[0].name.toUpperCase());
    }
  }, [uniqueExercisesList, selectedExercise]);

  if (loading || !isMounted) return (
    <div className="flex flex-col items-center justify-center h-full min-h-[300px] gap-4 text-white/20">
      <motion.div animate={{ rotate: 360 }} transition={{ duration: 1, repeat: Infinity, ease: "linear" }} className="w-8 h-8 border-2 border-accent/20 border-t-accent rounded-full" />
    </div>
  );

  // MANTENER COMPATIBILIDAD CON EMBED DEL DASHBOARD
  if (embed) {
    if (type === "frequency") {
        const now = new Date();
        const days = ['DOM', 'LUN', 'MAR', 'MIÉ', 'JUE', 'VIE', 'SÁB'];
        const startOfWeek = new Date();
        startOfWeek.setDate(now.getDate() - now.getDay());
        startOfWeek.setHours(0,0,0,0);

        const freqData = days.map((day, i) => {
            const dateAtDay = new Date(startOfWeek.getTime());
            dateAtDay.setDate(startOfWeek.getDate() + i);
            const sessions = workouts.filter(w => 
                w.createdAt.toDateString() === dateAtDay.toDateString()
            ).length;
            return { name: day, sesiones: sessions };
        });

        return (
            <div className="w-full h-full min-h-[280px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={freqData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.03)" vertical={false} />
                  <XAxis dataKey="name" stroke="rgba(255,255,255,0.2)" fontSize={10} tickLine={false} axisLine={false} dy={10} />
                  <YAxis stroke="rgba(255,255,255,0.2)" fontSize={10} tickLine={false} axisLine={false} />
                  <Tooltip content={<CustomTooltip />} cursor={{ fill: 'rgba(255,255,255,0.05)' }} />
                  <Bar dataKey="sesiones" fill="#00EEFF" radius={[4, 4, 0, 0]} barSize={20} />
                </BarChart>
              </ResponsiveContainer>
            </div>
        );
    }

    if (type === "muscle") {
        const muscleVolume = {};
        const exerciseToMuscle = {};
        Object.values(EXERCISES).flat().forEach(ex => {
            exerciseToMuscle[ex.name.toUpperCase()] = ex.muscle;
        });

        workouts.forEach(w => {
            w.exercises?.forEach(ex => {
                const muscle = exerciseToMuscle[ex.name.toUpperCase()] || 'OTROS';
                const volume = ex.sets?.reduce((acc, s) => acc + (Number(s.weight) * Number(s.reps) || 0), 0) || 0;
                muscleVolume[muscle] = (muscleVolume[muscle] || 0) + volume;
            });
        });

        const radarData = Object.keys(EXERCISES).map(m => ({
            subject: m,
            A: muscleVolume[m] || 0
        }));

        return (
            <div className="w-full h-full min-h-[300px] flex items-center justify-center">
              <ResponsiveContainer width="100%" height="100%">
                <RadarChart 
                    cx="50%" 
                    cy="50%" 
                    outerRadius="70%" 
                    data={radarData}
                    margin={{ top: 15, right: 30, bottom: 15, left: 30 }}
                >
                  <PolarGrid stroke="rgba(255,255,255,0.08)" />
                  <PolarAngleAxis 
                    dataKey="subject" 
                    tick={{ fill: 'rgba(255,255,255,0.3)', fontSize: 9, fontWeight: 900, letterSpacing: '0.1em' }} 
                  />
                  <Radar 
                    name="volumen" 
                    dataKey="A" 
                    stroke="#00EEFF" 
                    fill="#00EEFF" 
                    fillOpacity={0.4} 
                    strokeWidth={2}
                  />
                  <Tooltip content={<CustomTooltip />} />
                </RadarChart>
              </ResponsiveContainer>
            </div>
        );
    }

    // Default embed volume trend
    const chartData = workouts.map((w, i) => {
        const volume = w.exercises?.reduce((acc, ex) => {
            return acc + (ex.sets?.reduce((sAcc, s) => sAcc + (Number(s.weight) * Number(s.reps) || 0), 0) || 0);
        }, 0) || 0;
        return { name: w.createdAt.toLocaleDateString('es-ES', { day: '2-digit', month: '2-digit' }), volumen: volume };
    });

    return (
        <div className="w-full h-full min-h-[450px]">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={chartData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
              <defs>
                <linearGradient id="colorVolEmbed" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#00EEFF" stopOpacity={0.3}/>
                  <stop offset="95%" stopColor="#00EEFF" stopOpacity={0}/>
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.03)" vertical={false} />
              <XAxis dataKey="name" stroke="rgba(255,255,255,0.2)" fontSize={9} tickLine={false} axisLine={false} interval={Math.max(0, Math.floor(chartData.length / 6))} />
              <YAxis stroke="rgba(255,255,255,0.2)" fontSize={9} tickLine={false} axisLine={false} tickFormatter={(v) => `${(v/1000).toFixed(1)}k`} />
              <Tooltip content={<CustomTooltip />} />
              <Area type="monotone" dataKey="volumen" stroke="#00EEFF" fillOpacity={1} fill="url(#colorVolEmbed)" strokeWidth={2} />
            </AreaChart>
          </ResponsiveContainer>
        </div>
    );
  }

  // VISTA COMPLETA: INTELIGENCIA POR EJERCICIO
  const currentEx = selectedExercise ? exerciseStats[selectedExercise] : null;

  return (
    <div className="max-w-[1600px] mx-auto px-4 md:px-[5%] py-8 md:py-16 select-none">
      <motion.div 
        initial={{ opacity: 0, y: 10 }} 
        animate={{ opacity: 1, y: 0 }} 
        className="mb-10 md:mb-16 text-center md:text-left"
      >
        <div className="flex items-center justify-center md:justify-start gap-2 mb-4">
            <Activity size={14} className="text-accent" />
            <Badge variant="muted" className="text-[0.55rem] md:text-xs tracking-[0.2em] font-black uppercase">Intelligence Lab</Badge>
        </div>
        <h1 className="text-4xl md:text-8xl font-display font-black leading-[0.85] tracking-tighter bg-zenith-gradient bg-clip-text text-transparent uppercase py-1">
          ANÁLISIS POR<br/>EJERCICIO.
        </h1>
      </motion.div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 md:gap-12">
        {/* Selector de Ejercicios - Optimizado para Móvil (Sticky & Horizontal) */}
        <div className="lg:col-span-4 space-y-4 md:space-y-6">
            <div className="sticky top-[72px] md:top-24 z-30 bg-background/50 backdrop-blur-md pb-4 md:pb-0">
                <div className="relative mb-4">
                    <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-white/20" size={16} />
                    <input 
                        type="text" 
                        placeholder="Buscar ejercicio..." 
                        value={searchTerm}
                        onChange={(e) => setSearchTerm(e.target.value)}
                        className="w-full bg-white/[0.03] border border-white/10 p-4 pl-12 rounded-2xl text-base md:text-sm outline-none focus:border-accent transition-all placeholder:text-white/10"
                    />
                </div>
                
                {/* Lista Horizontal en Móvil, Vertical en PC */}
                <div className="flex lg:flex-col overflow-x-auto lg:overflow-y-auto lg:max-h-[600px] gap-2 pb-2 md:pb-0 md:pr-2 custom-scrollbar no-scrollbar">
                    {uniqueExercisesList.map((ex) => (
                        <button
                            key={ex.name}
                            onClick={() => setSelectedExercise(ex.name.toUpperCase())}
                            className={`whitespace-nowrap lg:whitespace-normal shrink-0 lg:w-full text-left p-4 lg:p-5 rounded-2xl transition-all flex items-center justify-between group cursor-pointer border ${selectedExercise === ex.name.toUpperCase() ? 'bg-accent text-black border-accent shadow-[0_10px_30px_rgba(var(--accent-rgb),0.3)]' : 'bg-white/[0.02] text-white/40 border-white/5 hover:bg-white/5 hover:border-white/10'}`}
                        >
                            <div className="pr-4">
                                <p className={`text-[0.7rem] md:text-xs font-black uppercase tracking-tight leading-none ${selectedExercise === ex.name.toUpperCase() ? 'text-black' : 'text-white/80'}`}>{ex.name}</p>
                                <p className={`text-[0.55rem] mt-2 font-black tracking-widest uppercase ${selectedExercise === ex.name.toUpperCase() ? 'text-black/40' : 'text-white/10'}`}>
                                    {(ex.totalVolume / 1000).toFixed(1)}T <span className="hidden md:inline">MOVILIZADAS</span>
                                </p>
                            </div>
                            <ChevronRight size={14} className={`hidden lg:block ${selectedExercise === ex.name.toUpperCase() ? 'text-black' : 'text-white/10 group-hover:translate-x-1 transition-transform'}`} />
                        </button>
                    ))}
                </div>
            </div>
        </div>

        {/* Contenido Principal - Gráficos */}
        <div className="lg:col-span-8 space-y-6 md:space-y-10 pb-24 md:pb-0">
            {currentEx ? (
                <AnimatePresence mode="wait">
                    <motion.div
                        key={selectedExercise}
                        initial={{ opacity: 0, x: 20 }}
                        animate={{ opacity: 1, x: 0 }}
                        exit={{ opacity: 0, x: -20 }}
                        className="space-y-6 md:space-y-10"
                    >
                        {/* Cabecera del Ejercicio (Cards en paralelo en móvil) */}
                        <div className="grid grid-cols-2 gap-4 md:gap-8">
                            <Card className="flex flex-col md:flex-row items-center md:items-center gap-4 md:gap-8 border-accent/20 bg-accent/[0.02] p-6 md:p-10 rounded-3xl md:rounded-[2.5rem] text-center md:text-left">
                                <div className="p-4 bg-accent/10 rounded-2xl text-accent">
                                    <Trophy size={28} md:size={32} />
                                </div>
                                <div>
                                    <p className="text-[0.5rem] md:text-[0.65rem] font-black text-white/30 uppercase tracking-[0.2em] mb-1">Récord</p>
                                    <p className="text-3xl md:text-5xl font-display font-black leading-none italic">{currentEx.maxWeight}<span className="text-base md:text-xl text-white/20 ml-2 font-sans not-italic font-bold">KG</span></p>
                                </div>
                            </Card>
                            <Card className="flex flex-col md:flex-row items-center md:items-center gap-4 md:gap-8 border-white/5 bg-white/[0.01] p-6 md:p-10 rounded-3xl md:rounded-[2.5rem] text-center md:text-left">
                                <div className="p-4 bg-white/5 rounded-2xl text-white/20">
                                    <TrendingUp size={28} md:size={32} />
                                </div>
                                <div>
                                    <p className="text-[0.5rem] md:text-[0.65rem] font-black text-white/30 uppercase tracking-[0.2em] mb-1">Volumen</p>
                                    <p className="text-3xl md:text-5xl font-display font-black leading-none italic">{(currentEx.totalVolume / 1000).toFixed(1)}<span className="text-base md:text-xl text-white/20 ml-2 font-sans not-italic font-bold">TON</span></p>
                                </div>
                            </Card>
                        </div>

                        {/* Gráfico de Progresión de Peso */}
                        <Card className="p-0 overflow-hidden rounded-3xl md:rounded-[2.5rem] border-white/5">
                            <div className="p-6 md:p-10 border-b border-white/5 bg-white/[0.02] flex justify-between items-center">
                                <div className="flex items-center gap-4">
                                    <div className="p-2 bg-accent/10 rounded-xl">
                                        <Target size={16} className="text-accent" />
                                    </div>
                                    <h3 className="text-[0.65rem] font-black uppercase tracking-[0.25em] text-white/60 leading-none">Carga Máxima</h3>
                                </div>
                                <Badge variant="primary" className="hidden md:block">Evolución de Fuerza</Badge>
                            </div>
                            <div className="p-4 md:p-10 h-[350px] md:h-[500px]">
                                <ResponsiveContainer width="100%" height="100%">
                                    <AreaChart data={currentEx.history} margin={{ top: 10, right: 10, left: -25, bottom: 0 }}>
                                        <defs>
                                            <linearGradient id="colorEx" x1="0" y1="0" x2="0" y2="1">
                                                <stop offset="5%" stopColor="#00EEFF" stopOpacity={0.3}/>
                                                <stop offset="95%" stopColor="#00EEFF" stopOpacity={0}/>
                                            </linearGradient>
                                        </defs>
                                        <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.03)" vertical={false} />
                                        <XAxis dataKey="date" stroke="rgba(255,255,255,0.2)" fontSize={9} tickLine={false} axisLine={false} dy={10} />
                                        <YAxis stroke="rgba(255,255,255,0.2)" fontSize={9} tickLine={false} axisLine={false} domain={['dataMin - 5', 'dataMax + 5']} />
                                        <Tooltip content={<CustomTooltip />} />
                                        <Area type="monotone" dataKey="weight" name="peso max" stroke="#00EEFF" fillOpacity={1} fill="url(#colorEx)" strokeWidth={3} />
                                    </AreaChart>
                                </ResponsiveContainer>
                            </div>
                        </Card>

                        {/* Comparativa de Volumen por Sesión */}
                        <Card className="p-0 overflow-hidden rounded-3xl md:rounded-[2.5rem] border-white/5">
                            <div className="p-6 md:p-10 border-b border-white/5 bg-white/[0.02]">
                                <div className="flex items-center gap-4">
                                    <div className="p-2 bg-white/5 rounded-xl">
                                        <Activity size={16} className="text-white/40" />
                                    </div>
                                    <h3 className="text-[0.65rem] font-black uppercase tracking-[0.25em] text-white/60 leading-none">Volumen por Sesión</h3>
                                </div>
                            </div>
                            <div className="p-4 md:p-10 h-[220px] md:h-[280px]">
                                <ResponsiveContainer width="100%" height="100%">
                                    <BarChart data={currentEx.history} margin={{ top: 0, right: 0, left: -30, bottom: 0 }}>
                                        <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.03)" vertical={false} />
                                        <XAxis dataKey="date" hide />
                                        <YAxis stroke="rgba(255,255,255,0.1)" fontSize={8} tickLine={false} axisLine={false} />
                                        <Tooltip content={<CustomTooltip />} cursor={{ fill: 'rgba(255,255,255,0.05)' }} />
                                        <Bar dataKey="volume" name="volumen" fill="rgba(255,255,255,0.05)" radius={[6, 6, 0, 0]} />
                                    </BarChart>
                                </ResponsiveContainer>
                            </div>
                        </Card>
                    </motion.div>
                </AnimatePresence>
            ) : (
                <div className="h-full flex flex-col items-center justify-center text-white/5 py-32 md:py-48">
                    <Dumbbell size={80} md:size={120} className="mb-8 opacity-10" />
                    <p className="text-[0.7rem] md:text-sm font-black uppercase tracking-[0.4em] text-center px-6">Selecciona inteligencia para analizar</p>
                </div>
            )}
        </div>
      </div>
    </div>
  );
};

export default StatsView;
