import React, { useState, useEffect, useMemo } from 'react';
import { db, auth } from '../firebase';
import { collection, query, where, onSnapshot, orderBy } from 'firebase/firestore';
import { 
  AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, 
  BarChart, Bar
} from 'recharts';
import { Activity, TrendingUp, Trophy, Target, Search, Dumbbell, ChevronRight, Heart, Timer, Flame, Compass, Footprints, Calendar } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { Card } from './ui/Card';
import { Badge } from './ui/Badge';
import { EXERCISES } from '../db/exercises';

// Modular Components
import CustomTooltip from './stats/CustomTooltip';
import MuscleHeatmap from './stats/MuscleHeatmap';
import { getExerciseVolume, getSetVolume } from '../utils/setMetrics';

const StatsView = ({ embed = false, type = "volume" }) => {
  const [workouts, setWorkouts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedExercise, setSelectedExercise] = useState(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [isMounted, setIsMounted] = useState(false);
  const [activeTab, setActiveTab] = useState('strength');
  const [selectedCardioType, setSelectedCardioType] = useState('TODOS');

  useEffect(() => {
    setIsMounted(true);
    if (!auth.currentUser) return;
    const q = query(
        collection(db, 'workouts'),
        where('userId', '==', auth.currentUser.uid),
        orderBy('createdAt', 'asc')
    );
    const unsubscribe = onSnapshot(q, (querySnapshot) => {
        const data = querySnapshot.docs.map(doc => ({
            ...doc.data(),
            createdAt: doc.data().createdAt?.toDate() || new Date()
        }));
        setWorkouts(data);
        setLoading(false);
    }, (err) => {
        console.error(err);
        setLoading(false);
    });
    return unsubscribe;
  }, []);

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
        let sessionMax1RM = 0;
        let sessionVolume = 0;
        ex.sets?.forEach(s => {
          const w_val = Number(s.weight) || 0;
          const r_val = Number(s.reps) || 0;
          
          // Epley Formula: 1RM = w * (1 + r/30)
          const theoretical1RM = r_val > 1 ? w_val * (1 + r_val / 30) : w_val;
          
          if (w_val > sessionMax) sessionMax = w_val;
          if (theoretical1RM > sessionMax1RM) sessionMax1RM = theoretical1RM;
          
          if (w_val > stats[name].maxWeight) stats[name].maxWeight = w_val;
          if (!stats[name].max1RM || theoretical1RM > stats[name].max1RM) {
            stats[name].max1RM = theoretical1RM;
          }
          
          sessionVolume += getSetVolume(s);
          stats[name].totalReps += r_val + (s.drops?.reduce((acc, d) => acc + (Number(d.reps) || 0), 0) || 0);
        });
        
        stats[name].totalVolume += sessionVolume;
        stats[name].history.push({
          date: w.createdAt.toLocaleDateString('es-ES', { day: '2-digit', month: '2-digit' }),
          weight: sessionMax,
          theoretical1RM: Math.round(sessionMax1RM * 10) / 10,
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

  const cardioSessions = useMemo(() => {
    return workouts
      .filter(w => w.sessionType === 'cardio' && w.cardioStats)
      .map(w => ({
        ...w,
        duration: Number(w.cardioStats.duration) || 0,
        distance: Number(w.cardioStats.distance) || 0,
        calories: Number(w.cardioStats.calories) || 0,
        heartRate: Number(w.cardioStats.heartRate) || 0,
        steps: Number(w.cardioStats.steps) || 0,
        date: w.createdAt.toLocaleDateString('es-ES', { day: '2-digit', month: '2-digit' }),
        fullDate: w.createdAt.toLocaleDateString('es-ES', { day: '2-digit', month: '2-digit', year: 'numeric' }),
        type: w.cardioStats.type || 'General'
      }));
  }, [workouts]);

  const uniqueCardioTypes = useMemo(() => {
    const types = new Set(cardioSessions.map(s => s.type));
    return ['TODOS', ...Array.from(types)];
  }, [cardioSessions]);

  const filteredCardioSessions = useMemo(() => {
    if (selectedCardioType === 'TODOS') return cardioSessions;
    return cardioSessions.filter(s => s.type === selectedCardioType);
  }, [cardioSessions, selectedCardioType]);

  const cardioTotals = useMemo(() => {
    let duration = 0;
    let distance = 0;
    let calories = 0;
    let steps = 0;
    let heartRatesCount = 0;
    let heartRatesSum = 0;
    
    filteredCardioSessions.forEach(s => {
      duration += s.duration;
      distance += s.distance;
      calories += s.calories;
      steps += s.steps;
      if (s.heartRate > 0) {
        heartRatesSum += s.heartRate;
        heartRatesCount++;
      }
    });
    
    return { 
      duration, 
      distance: Math.round(distance * 10) / 10, 
      calories, 
      steps,
      avgHeartRate: heartRatesCount > 0 ? Math.round(heartRatesSum / heartRatesCount) : 0
    };
  }, [filteredCardioSessions]);

  const cardioByType = useMemo(() => {
    const counts = {};
    cardioSessions.forEach(s => {
      counts[s.type] = (counts[s.type] || 0) + 1;
    });
    return Object.entries(counts).map(([name, value]) => ({ name, sesiones: value }));
  }, [cardioSessions]);

  const cardioTimeline = useMemo(() => {
    return [...filteredCardioSessions].reverse().map(s => ({
      name: s.date,
      duration: s.duration,
      distance: s.distance,
      calories: s.calories,
      steps: s.steps,
      type: s.type
    }));
  }, [filteredCardioSessions]);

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

  // VISTA EMBEBIDA (DASHBOARD)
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
            const sessions = workouts.filter(w => w.createdAt.toDateString() === dateAtDay.toDateString()).length;
            return { name: day, sesiones: sessions };
        });

        return (
            <div className="w-full h-full min-h-[280px]">
              <ResponsiveContainer width="100%" height="100%" minWidth={1} minHeight={1}>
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

        const thirtyDaysAgo = new Date();
        thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
        
        workouts.filter(w => w.createdAt >= thirtyDaysAgo).forEach(w => {
            w.exercises?.forEach(ex => {
                const muscle = exerciseToMuscle[ex.name.toUpperCase()] || 'OTROS';
                const volume = getExerciseVolume(ex);
                muscleVolume[muscle] = (muscleVolume[muscle] || 0) + volume;
            });
        });

        const maxVolume = Math.max(...Object.values(muscleVolume).filter(v => typeof v === 'number'), 1);

        return (
            <div className="w-full h-full min-h-[300px] flex flex-col justify-center relative">
              <MuscleHeatmap data={muscleVolume} maxVolume={maxVolume} />
              <div className="absolute top-2 right-2 flex flex-col gap-1 items-end pointer-events-none">
                <span className="text-[0.45rem] font-black text-white/20 uppercase">Intensidad</span>
                <div className="w-16 h-1.5 rounded-full bg-gradient-to-r from-white/5 to-accent border border-white/10" />
                <span className="text-[0.4rem] text-accent font-bold mt-1 uppercase">Últimos 30 días</span>
              </div>
            </div>
        );
    }

    const chartData = workouts.map((w, i) => {
        const volume = w.exercises?.reduce((acc, ex) => {
            return acc + getExerciseVolume(ex);
        }, 0) || 0;
        return { name: w.createdAt.toLocaleDateString('es-ES', { day: '2-digit', month: '2-digit' }), volumen: volume };
    });

    return (
        <div className="w-full h-full min-h-[450px]">
          <ResponsiveContainer width="100%" height="100%" minWidth={1} minHeight={1}>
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
        className="mb-10 md:mb-16 text-center md:text-left flex flex-col md:flex-row md:items-end md:justify-between gap-6"
      >
        <div className="text-left">
          <div className="flex items-center justify-center md:justify-start gap-2 mb-4">
              <Activity size={14} className="text-accent" />
              <Badge variant="muted" className="text-[0.55rem] md:text-xs tracking-[0.2em] font-black uppercase">Intelligence Lab</Badge>
          </div>
          <h1 className="text-4xl md:text-8xl font-display font-black leading-[0.85] tracking-tighter bg-zenith-gradient bg-clip-text text-transparent uppercase py-1">
            {activeTab === 'strength' ? 'ANÁLISIS DE\nFUERZA.' : 'ANÁLISIS DE\nCARDIO.'}
          </h1>
        </div>

        {/* Tab Toggle Control */}
        <div className="flex justify-center md:justify-end gap-3 shrink-0">
          <button 
            onClick={() => setActiveTab('strength')}
            className={`px-6 py-3 rounded-2xl font-black text-[0.65rem] tracking-[0.15em] uppercase transition-all duration-300 border ${activeTab === 'strength' ? 'bg-accent text-black border-accent shadow-[0_4px_20px_rgba(var(--accent-rgb),0.25)]' : 'bg-white/[0.02] text-white/40 border-white/5 hover:bg-white/5 hover:border-white/10'}`}
          >
            Fuerza
          </button>
          <button 
            onClick={() => setActiveTab('cardio')}
            className={`px-6 py-3 rounded-2xl font-black text-[0.65rem] tracking-[0.15em] uppercase transition-all duration-300 border ${activeTab === 'cardio' ? 'bg-accent text-black border-accent shadow-[0_4px_20px_rgba(var(--accent-rgb),0.25)]' : 'bg-white/[0.02] text-white/40 border-white/5 hover:bg-white/5 hover:border-white/10'}`}
          >
            Cardio
          </button>
        </div>
      </motion.div>

      <AnimatePresence mode="wait">
        {activeTab === 'strength' ? (
          <motion.div 
            key="strength-view"
            initial={{ opacity: 0, y: 15 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -15 }}
            className="grid grid-cols-1 lg:grid-cols-12 gap-8 md:gap-12"
          >
            {/* Selector de Ejercicios */}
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
                    
                    <div className="flex lg:flex-col overflow-x-auto lg:overflow-y-auto lg:max-h-[600px] gap-2 pb-2 md:pb-0 md:pr-2 custom-scrollbar no-scrollbar text-left">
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
                    <div className="space-y-6 md:space-y-10">
                        {/* Cabecera del Ejercicio */}
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 md:gap-8">
                            <Card className="flex flex-col md:flex-row items-center md:items-center gap-4 md:gap-8 border-accent/20 bg-accent/[0.02] p-6 md:p-8 rounded-3xl md:rounded-[2rem] text-center md:text-left">
                                <div className="p-4 bg-accent/10 rounded-2xl text-accent">
                                    <Trophy size={28} />
                                </div>
                                <div className="text-left">
                                    <p className="text-[0.5rem] md:text-[0.65rem] font-black text-white/30 uppercase tracking-[0.2em] mb-1">Récord Absoluto</p>
                                    <p className="text-3xl md:text-4xl font-display font-black leading-none italic">{currentEx.maxWeight}<span className="text-base text-white/20 ml-2 font-sans not-italic font-bold">KG</span></p>
                                </div>
                            </Card>
                            <Card className="flex flex-col md:flex-row items-center md:items-center gap-4 md:gap-8 border-accent/40 bg-accent/[0.05] p-6 md:p-8 rounded-3xl md:rounded-[2rem] text-center md:text-left shadow-[0_0_20px_rgba(var(--accent-rgb),0.1)]">
                                <div className="p-4 bg-accent/20 rounded-2xl text-accent">
                                    <TrendingUp size={28} />
                                </div>
                                <div className="text-left">
                                    <p className="text-[0.5rem] md:text-[0.65rem] font-black text-accent/50 uppercase tracking-[0.2em] mb-1">1RM Estimado</p>
                                    <p className="text-3xl md:text-4xl font-display font-black leading-none italic">{Math.round(currentEx.max1RM)}<span className="text-base text-accent/30 ml-2 font-sans not-italic font-bold">KG</span></p>
                                </div>
                            </Card>
                            <Card className="flex flex-col md:flex-row items-center md:items-center gap-4 md:gap-8 border-white/5 bg-white/[0.01] p-6 md:p-8 rounded-3xl md:rounded-[2rem] text-center md:text-left">
                                <div className="p-4 bg-white/5 rounded-2xl text-white/20">
                                    <Activity size={28} />
                                </div>
                                <div className="text-left">
                                    <p className="text-[0.5rem] md:text-[0.65rem] font-black text-white/30 uppercase tracking-[0.2em] mb-1">Volumen Total</p>
                                    <p className="text-3xl md:text-4xl font-display font-black leading-none italic">{(currentEx.totalVolume / 1000).toFixed(1)}<span className="text-base text-white/20 ml-2 font-sans not-italic font-bold">TON</span></p>
                                </div>
                            </Card>
                        </div>

                        {/* Gráfico de Progresión de Peso */}
                        <Card className="p-0 overflow-hidden rounded-3xl md:rounded-[2.5rem] border-white/5">
                            <div className="p-6 md:p-10 border-b border-white/5 bg-white/[0.02] flex justify-between items-center text-left">
                                <div className="flex items-center gap-4">
                                    <div className="p-2 bg-accent/10 rounded-xl">
                                        <Target size={16} className="text-accent" />
                                    </div>
                                    <h3 className="text-[0.65rem] font-black uppercase tracking-[0.25em] text-white/60 leading-none">Carga Máxima</h3>
                                </div>
                                <Badge variant="primary" className="hidden md:block">Evolución de Fuerza</Badge>
                            </div>
                            <div className="p-4 md:p-10 h-[350px] md:h-[500px]">
                                <ResponsiveContainer width="100%" height="100%" minWidth={1} minHeight={1}>
                                    <AreaChart data={currentEx.history} margin={{ top: 10, right: 10, left: -25, bottom: 0 }}>
                                        <defs>
                                            <linearGradient id="colorWeight" x1="0" y1="0" x2="0" y2="1">
                                                <stop offset="5%" stopColor="#ffffff" stopOpacity={0.1}/>
                                                <stop offset="95%" stopColor="#ffffff" stopOpacity={0}/>
                                            </linearGradient>
                                            <linearGradient id="color1RM" x1="0" y1="0" x2="0" y2="1">
                                                <stop offset="5%" stopColor="#00EEFF" stopOpacity={0.3}/>
                                                <stop offset="95%" stopColor="#00EEFF" stopOpacity={0}/>
                                            </linearGradient>
                                        </defs>
                                        <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.03)" vertical={false} />
                                        <XAxis dataKey="date" stroke="rgba(255,255,255,0.2)" fontSize={9} tickLine={false} axisLine={false} dy={10} />
                                        <YAxis stroke="rgba(255,255,255,0.2)" fontSize={9} tickLine={false} axisLine={false} domain={['dataMin - 10', 'dataMax + 10']} />
                                        <Tooltip content={<CustomTooltip />} />
                                        <Area type="monotone" dataKey="theoretical1RM" name="1RM Estimado" stroke="#00EEFF" fillOpacity={1} fill="url(#color1RM)" strokeWidth={3} />
                                        <Area type="monotone" dataKey="weight" name="Peso Máx" stroke="rgba(255,255,255,0.2)" fillOpacity={1} fill="url(#colorWeight)" strokeWidth={2} strokeDasharray="5 5" />
                                    </AreaChart>
                                </ResponsiveContainer>
                            </div>
                        </Card>

                        {/* Comparativa de Volumen por Sesión */}
                        <Card className="p-0 overflow-hidden rounded-3xl md:rounded-[2.5rem] border-white/5">
                            <div className="p-6 md:p-10 border-b border-white/5 bg-white/[0.02] text-left">
                                <div className="flex items-center gap-4">
                                    <div className="p-2 bg-white/5 rounded-xl">
                                        <Activity size={16} className="text-white/40" />
                                    </div>
                                    <h3 className="text-[0.65rem] font-black uppercase tracking-[0.25em] text-white/60 leading-none">Volumen por Sesión</h3>
                                </div>
                            </div>
                            <div className="p-4 md:p-10 h-[220px] md:h-[280px]">
                                <ResponsiveContainer width="100%" height="100%" minWidth={1} minHeight={1}>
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
                    </div>
                ) : (
                    <div className="h-full flex flex-col items-center justify-center text-white/5 py-32 md:py-48 text-left">
                        <Dumbbell size={80} md:size={120} className="mb-8 opacity-10" />
                        <p className="text-[0.7rem] md:text-sm font-black uppercase tracking-[0.4em] text-center px-6">Selecciona inteligencia para analizar</p>
                    </div>
                )}
            </div>
          </motion.div>
        ) : (
          <motion.div 
            key="cardio-view"
            initial={{ opacity: 0, y: 15 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -15 }}
            className="grid grid-cols-1 lg:grid-cols-12 gap-8 md:gap-12"
          >
            {/* Left Column: Cardio Type Selector */}
            <div className="lg:col-span-4 space-y-4 md:space-y-6">
              <div className="sticky top-[72px] md:top-24 z-30 bg-background/50 backdrop-blur-md pb-4 md:pb-0">
                <div className="relative mb-6">
                  <p className="text-[0.55rem] md:text-xs font-black uppercase tracking-[0.25em] text-white/40 mb-3">Filtro de Cardio</p>
                </div>
                
                <div className="flex lg:flex-col overflow-x-auto lg:overflow-y-auto lg:max-h-[600px] gap-2 pb-2 md:pb-0 md:pr-2 custom-scrollbar no-scrollbar text-left">
                  {uniqueCardioTypes.map((type) => (
                    <button
                      key={type}
                      onClick={() => setSelectedCardioType(type)}
                      className={`whitespace-nowrap lg:whitespace-normal shrink-0 lg:w-full text-left p-4 lg:p-5 rounded-2xl transition-all flex items-center justify-between group cursor-pointer border ${selectedCardioType === type ? 'bg-accent text-black border-accent shadow-[0_10px_30px_rgba(var(--accent-rgb),0.3)]' : 'bg-white/[0.02] text-white/40 border-white/5 hover:bg-white/5 hover:border-white/10'}`}
                    >
                      <div className="pr-4">
                        <p className={`text-[0.7rem] md:text-xs font-black uppercase tracking-tight leading-none ${selectedCardioType === type ? 'text-black' : 'text-white/80'}`}>{type}</p>
                        <p className={`text-[0.55rem] mt-2 font-black tracking-widest uppercase ${selectedCardioType === type ? 'text-black/40' : 'text-white/10'}`}>
                          {cardioSessions.filter(s => type === 'TODOS' || s.type === type).length} SESIONES
                        </p>
                      </div>
                      <ChevronRight size={14} className={`hidden lg:block ${selectedCardioType === type ? 'text-black' : 'text-white/10 group-hover:translate-x-1 transition-transform'}`} />
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Right Column: Cardio Stats Content */}
            <div className="lg:col-span-8 space-y-6 md:space-y-10 pb-24 md:pb-0">
              {cardioSessions.length > 0 ? (
                <div className="space-y-6 md:space-y-10">
                  {/* Summary Cards */}
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-4 md:gap-6">
                    <Card className="flex flex-col items-center justify-center p-6 border-white/5 bg-white/[0.01] text-center rounded-2xl md:rounded-[1.5rem]">
                      <div className="p-3 bg-accent/10 rounded-2xl text-accent mb-3">
                        <Timer size={20} />
                      </div>
                      <p className="text-[0.5rem] font-black text-white/30 uppercase tracking-[0.2em] mb-1">Duración Total</p>
                      <p className="text-xl md:text-2xl font-display font-black leading-none italic">{cardioTotals.duration}<span className="text-[0.65rem] text-white/20 ml-1 font-sans not-italic font-bold">MIN</span></p>
                    </Card>
                    
                    <Card className="flex flex-col items-center justify-center p-6 border-white/5 bg-white/[0.01] text-center rounded-2xl md:rounded-[1.5rem]">
                      <div className="p-3 bg-accent/10 rounded-2xl text-accent mb-3">
                        <Compass size={20} />
                      </div>
                      <p className="text-[0.5rem] font-black text-white/30 uppercase tracking-[0.2em] mb-1">Distancia Total</p>
                      <p className="text-xl md:text-2xl font-display font-black leading-none italic">{cardioTotals.distance}<span className="text-[0.65rem] text-white/20 ml-1 font-sans not-italic font-bold">KM</span></p>
                    </Card>
                    
                    <Card className="flex flex-col items-center justify-center p-6 border-white/5 bg-white/[0.01] text-center rounded-2xl md:rounded-[1.5rem]">
                      <div className="p-3 bg-accent/10 rounded-2xl text-accent mb-3">
                        <Flame size={20} />
                      </div>
                      <p className="text-[0.5rem] font-black text-white/30 uppercase tracking-[0.2em] mb-1">Calorías Total</p>
                      <p className="text-xl md:text-2xl font-display font-black leading-none italic">{cardioTotals.calories}<span className="text-[0.65rem] text-white/20 ml-1 font-sans not-italic font-bold">KCAL</span></p>
                    </Card>
                    
                    <Card className="flex flex-col items-center justify-center p-6 border-white/5 bg-white/[0.01] text-center rounded-2xl md:rounded-[1.5rem]">
                      <div className="p-3 bg-accent/10 rounded-2xl text-accent mb-3">
                        {selectedCardioType === 'Caminar' || selectedCardioType === 'TODOS' && cardioTotals.steps > 0 ? (
                          <Footprints size={20} />
                        ) : (
                          <Heart size={20} />
                        )}
                      </div>
                      {selectedCardioType === 'Caminar' || selectedCardioType === 'TODOS' && cardioTotals.steps > 0 ? (
                        <>
                          <p className="text-[0.5rem] font-black text-white/30 uppercase tracking-[0.2em] mb-1">Pasos Totales</p>
                          <p className="text-xl md:text-2xl font-display font-black leading-none italic">{(cardioTotals.steps / 1000).toFixed(1)}<span className="text-[0.65rem] text-white/20 ml-1 font-sans not-italic font-bold">K</span></p>
                        </>
                      ) : (
                        <>
                          <p className="text-[0.5rem] font-black text-white/30 uppercase tracking-[0.2em] mb-1">Pulso Promedio</p>
                          <p className="text-xl md:text-2xl font-display font-black leading-none italic">{cardioTotals.avgHeartRate > 0 ? cardioTotals.avgHeartRate : '--'}<span className="text-[0.65rem] text-white/20 ml-1 font-sans not-italic font-bold">PPM</span></p>
                        </>
                      )}
                    </Card>
                  </div>

                  {/* Cardio Timeline Area Chart */}
                  <Card className="p-0 overflow-hidden rounded-3xl md:rounded-[2.5rem] border-white/5">
                    <div className="p-6 md:p-10 border-b border-white/5 bg-white/[0.02] flex justify-between items-center text-left">
                      <div className="flex items-center gap-4">
                        <div className="p-2 bg-accent/10 rounded-xl">
                          <Activity size={16} className="text-accent" />
                        </div>
                        <h3 className="text-[0.65rem] font-black uppercase tracking-[0.25em] text-white/60 leading-none">Evolución de Cardio ({selectedCardioType})</h3>
                      </div>
                      <Badge variant="primary">Volumen y Distancia</Badge>
                    </div>
                    <div className="p-4 md:p-10 h-[350px] md:h-[500px]">
                      {cardioTimeline.length > 0 ? (
                        <ResponsiveContainer width="100%" height="100%" minWidth={1} minHeight={1}>
                          <AreaChart data={cardioTimeline} margin={{ top: 10, right: 10, left: -25, bottom: 0 }}>
                            <defs>
                              <linearGradient id="colorCardioDuration" x1="0" y1="0" x2="0" y2="1">
                                <stop offset="5%" stopColor="#00EEFF" stopOpacity={0.25}/>
                                <stop offset="95%" stopColor="#00EEFF" stopOpacity={0}/>
                              </linearGradient>
                            </defs>
                            <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.03)" vertical={false} />
                            <XAxis dataKey="name" stroke="rgba(255,255,255,0.2)" fontSize={9} tickLine={false} axisLine={false} dy={10} />
                            <YAxis stroke="rgba(255,255,255,0.2)" fontSize={9} tickLine={false} axisLine={false} />
                            <Tooltip 
                              content={<CustomTooltip />} 
                              contentStyle={{ backgroundColor: '#0A0A0A', borderColor: 'rgba(255,255,255,0.1)' }}
                            />
                            <Area type="monotone" dataKey="duration" name="Duración (min)" stroke="#00EEFF" fillOpacity={1} fill="url(#colorCardioDuration)" strokeWidth={3} />
                            <Area type="monotone" dataKey="distance" name="Distancia (km)" stroke="rgba(255,255,255,0.4)" fill="none" strokeWidth={2} strokeDasharray="5 5" />
                          </AreaChart>
                        </ResponsiveContainer>
                      ) : (
                        <div className="h-full flex flex-col items-center justify-center text-white/10 text-center py-20">
                          <Calendar size={48} className="mb-4 opacity-20" />
                          <p className="text-xs uppercase tracking-widest font-black text-white/40">Sin datos para graficar</p>
                        </div>
                      )}
                    </div>
                  </Card>

                  {/* Recent Sessions History table */}
                  <Card className="p-0 overflow-hidden rounded-3xl border-white/5 bg-white/[0.01]">
                    <div className="p-6 border-b border-white/5 bg-white/[0.02] text-left flex justify-between items-center">
                      <div className="flex items-center gap-3">
                        <Calendar size={16} className="text-white/40" />
                        <h3 className="text-[0.65rem] font-black uppercase tracking-[0.25em] text-white/60 leading-none">Sesiones Recientes</h3>
                      </div>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs md:text-sm">
                        <thead>
                          <tr className="border-b border-white/5 text-[0.6rem] font-black tracking-widest text-white/20 uppercase bg-white/[0.01]">
                            <th className="py-4 px-6">Fecha</th>
                            <th className="py-4 px-6">Tipo</th>
                            <th className="py-4 px-6 text-right">Duración</th>
                            <th className="py-4 px-6 text-right">Distancia</th>
                            <th className="py-4 px-6 text-right">Calorías</th>
                          </tr>
                        </thead>
                        <tbody>
                          {filteredCardioSessions.slice(0, 10).map((session, index) => (
                            <tr key={session.id || index} className="border-b border-white/5 hover:bg-white/[0.02] transition-all">
                              <td className="py-4 px-6 font-bold text-white/80">{session.fullDate}</td>
                              <td className="py-4 px-6">
                                <Badge variant="muted" className="text-[0.55rem] font-black uppercase tracking-wider">{session.type}</Badge>
                              </td>
                              <td className="py-4 px-6 text-right font-display italic text-white/90">{session.duration} min</td>
                              <td className="py-4 px-6 text-right font-display italic text-accent">{session.distance > 0 ? `${session.distance} km` : '--'}</td>
                              <td className="py-4 px-6 text-right font-display italic text-white/60">{session.calories > 0 ? `${session.calories} kcal` : '--'}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </Card>
                </div>
              ) : (
                <div className="h-full flex flex-col items-center justify-center text-white/5 py-32 md:py-48 text-left">
                  <Compass size={80} md:size={120} className="mb-8 opacity-10" />
                  <p className="text-[0.7rem] md:text-sm font-black uppercase tracking-[0.4em] text-center px-6">No hay sesiones de cardio registradas</p>
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

export default StatsView;