import React, { useState, useEffect, useMemo, lazy, Suspense } from 'react';
import { toSentenceCase } from '../utils/formatText';
import { useWorkouts } from '../context/WorkoutsContext';
import {
  AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  BarChart, Bar
} from 'recharts';
import { Activity, TrendingUp, Trophy, Target, Search, Dumbbell, ChevronRight, Heart, Timer, Flame, Compass, Footprints, Calendar, Medal, Sparkles } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { Card } from './ui/Card';
import { Badge } from './ui/Badge';
import { getExerciseMuscleGroup } from '../utils/muscleFreshness';

// Modular Components
import CustomTooltip from './stats/CustomTooltip';
import MuscleHeatmap from './stats/MuscleHeatmap';
import { getExerciseVolume, getSetVolume, getSetReps, getEligiblePREntries, calculate1RM } from '../utils/setMetrics';
import { getExerciseGroupingKey, resolveExercise } from '../utils/exerciseResolution';
import { toMadridDateId, startOfWeekMondayId, addDaysToDateId } from '../utils/dateUtils';
import { getWorkoutDate } from '../utils/workoutDate';
import { getRepRangePRs } from '../utils/strengthMetrics';
import { listWrappedMonths, monthLabel } from '../utils/monthlyWrapped';
import { CardioCrown, MetalBadge } from './rewards/RewardPerks';

// Se descargan aparte: la fuerza relativa lee los pesajes y el Wrapped solo hace falta al abrirlo
const RelativeStrengthCard = lazy(() => import('./stats/RelativeStrengthCard'));
const WrappedStories = lazy(() => import('./wrapped/WrappedStories'));

const formatDateId = (dateId) => dateId ? `${dateId.slice(8, 10)}/${dateId.slice(5, 7)}/${dateId.slice(0, 4)}` : '';

const StatsView = ({ embed = false, type = "volume" }) => {
  const { workouts: sharedWorkouts, loading } = useWorkouts();
  const workouts = useMemo(() => [...sharedWorkouts].sort((a, b) => getWorkoutDate(a) - getWorkoutDate(b)), [sharedWorkouts]);
  const [selectedExercise, setSelectedExercise] = useState(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [isMounted, setIsMounted] = useState(false);
  const [activeTab, setActiveTab] = useState('strength');
  const [selectedCardioType, setSelectedCardioType] = useState('TODOS');
  const [wrappedMonth, setWrappedMonth] = useState('');
  const [wrappedOpen, setWrappedOpen] = useState(false);

  useEffect(() => {
    setIsMounted(true);
  }, []);

  const exerciseStats = useMemo(() => {
    const stats = {};
    workouts.forEach(w => {
      const dateId = toMadridDateId(getWorkoutDate(w));
      w.exercises?.forEach(ex => {
        if (!ex.name && !ex.exerciseId) return;
        const groupingKey = getExerciseGroupingKey(ex);
        const resolved = resolveExercise(ex);
        const canonicalName = resolved.name || ex.name;
        const muscle = resolved.muscle || ex.muscle || 'Otros';

        if (!stats[groupingKey]) {
          stats[groupingKey] = {
            exerciseId: resolved.exerciseId || null,
            groupingKey,
            name: canonicalName,
            history: [],
            maxWeight: 0,
            totalVolume: 0,
            totalReps: 0,
            entries: [],
            muscle
          };
        }

        let sessionMax = 0;
        let sessionMax1RM = 0;
        let sessionVolume = 0;
        ex.sets?.forEach(s => {
          const eligibleEntries = getEligiblePREntries(s);
          eligibleEntries.forEach(entry => {
            const w_val = entry.weight;
            const r_val = entry.reps;
            const theoretical1RM = calculate1RM(w_val, r_val);
            stats[groupingKey].entries.push({ weight: w_val, reps: r_val, dateId });

            if (w_val > sessionMax) sessionMax = w_val;
            if (theoretical1RM > sessionMax1RM) sessionMax1RM = theoretical1RM;

            if (w_val > stats[groupingKey].maxWeight) stats[groupingKey].maxWeight = w_val;
            if (!stats[groupingKey].max1RM || theoretical1RM > stats[groupingKey].max1RM) {
              stats[groupingKey].max1RM = theoretical1RM;
            }
          });

          sessionVolume += getSetVolume(s);
          stats[groupingKey].totalReps += getSetReps(s);
        });

        stats[groupingKey].totalVolume += sessionVolume;
        stats[groupingKey].history.push({
          date: getWorkoutDate(w).toLocaleDateString('es-ES', { timeZone: 'Europe/Madrid', day: '2-digit', month: '2-digit' }),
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
        date: getWorkoutDate(w).toLocaleDateString('es-ES', { timeZone: 'Europe/Madrid', day: '2-digit', month: '2-digit' }),
        fullDate: getWorkoutDate(w).toLocaleDateString('es-ES', { timeZone: 'Europe/Madrid', day: '2-digit', month: '2-digit', year: 'numeric' }),
        type: w.cardioStats.type || 'General'
      }));
  }, [workouts]);

  // Meses cerrados con entrenos para volver a ver su Wrapped
  const wrappedMonths = useMemo(() => listWrappedMonths(workouts, new Date()), [workouts]);
  const selectedWrappedMonth = wrappedMonths.includes(wrappedMonth) ? wrappedMonth : wrappedMonths[0] || '';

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
      setSelectedExercise(uniqueExercisesList[0].groupingKey);
    }
  }, [uniqueExercisesList, selectedExercise]);

  if (loading || !isMounted) return (
    <div className="flex flex-col items-center justify-center h-full min-h-[300px] gap-4 text-ink-3">
      <div className="w-6 h-6 border-2 border-accent/20 border-t-accent rounded-full animate-spin" />
    </div>
  );

  // VISTA EMBEBIDA (DASHBOARD)
  if (embed) {
    if (type === "frequency") {
        const now = new Date();
        const days = ['LUN', 'MAR', 'MIÉ', 'JUE', 'VIE', 'SÁB', 'DOM'];
        const startOfWeek = startOfWeekMondayId(now);

        const freqData = days.map((day, i) => {
            const dateAtDay = addDaysToDateId(startOfWeek, i);
            const sessions = workouts.filter(w => toMadridDateId(getWorkoutDate(w)) === dateAtDay).length;
            return { name: day, sesiones: sessions };
        });

        return (
            <div className="w-full h-full min-h-[280px]">
              <ResponsiveContainer width="100%" height="100%" minWidth={1} minHeight={1}>
                <BarChart data={freqData} margin={{ top: 10, right: 10, left: -15, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.03)" vertical={false} />
                  <XAxis dataKey="name" stroke="rgba(255,255,255,0.2)" fontSize={11} tick={{ fontSize: 11 }} tickLine={false} axisLine={false} dy={10} />
                  <YAxis stroke="rgba(255,255,255,0.2)" fontSize={11} tick={{ fontSize: 11 }} tickLine={false} axisLine={false} allowDecimals={false} width={32} />
                  <Tooltip content={<CustomTooltip />} cursor={{ fill: 'rgba(255,255,255,0.05)' }} />
                  <Bar isAnimationActive animationDuration={700} animationEasing="ease-out" dataKey="sesiones" fill="var(--color-accent)" radius={[4, 4, 0, 0]} barSize={20} />
                </BarChart>
              </ResponsiveContainer>
            </div>
        );
    }

    if (type === "muscle") {
        const muscleVolume = {};
        const thirtyDaysAgo = addDaysToDateId(toMadridDateId(new Date()), -30);

        workouts.filter(w => toMadridDateId(getWorkoutDate(w)) >= thirtyDaysAgo).forEach(w => {
            w.exercises?.forEach(ex => {
                const muscle = getExerciseMuscleGroup(ex);
                const volume = getExerciseVolume(ex);
                muscleVolume[muscle] = (muscleVolume[muscle] || 0) + volume;
            });
        });

        const maxVolume = Math.max(...Object.values(muscleVolume).filter(v => typeof v === 'number'), 1);

        return (
            <div className="w-full">
              <MuscleHeatmap data={muscleVolume} maxVolume={maxVolume} workouts={workouts} />
            </div>
        );
    }

    const chartData = workouts.map((w) => {
        const volume = w.exercises?.reduce((acc, ex) => {
            return acc + getExerciseVolume(ex);
        }, 0) || 0;
        return { name: getWorkoutDate(w).toLocaleDateString('es-ES', { timeZone: 'Europe/Madrid', day: '2-digit', month: '2-digit' }), volumen: volume };
    });

    return (
        <div className="w-full h-full min-h-[200px]">
          <ResponsiveContainer width="100%" height="100%" minWidth={1} minHeight={1}>
            <AreaChart data={chartData} margin={{ top: 10, right: 10, left: -10, bottom: 0 }}>
              <defs>
                <linearGradient id="colorVolEmbed" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="var(--color-accent)" stopOpacity={0.3}/>
                  <stop offset="95%" stopColor="var(--color-accent)" stopOpacity={0}/>
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.03)" vertical={false} />
              <XAxis dataKey="name" stroke="rgba(255,255,255,0.2)" fontSize={11} tick={{ fontSize: 11 }} tickLine={false} axisLine={false} interval="preserveStartEnd" minTickGap={24} />
              <YAxis stroke="rgba(255,255,255,0.2)" fontSize={11} tick={{ fontSize: 11 }} tickLine={false} axisLine={false} tickFormatter={(v) => `${(v/1000).toFixed(1)}k`} width={40} />
              <Tooltip content={<CustomTooltip />} />
              <Area isAnimationActive animationDuration={700} animationEasing="ease-out" type="monotone" dataKey="volumen" stroke="var(--color-accent)" fillOpacity={1} fill="url(#colorVolEmbed)" strokeWidth={2} />
            </AreaChart>
          </ResponsiveContainer>
        </div>
    );
  }

  // VISTA COMPLETA: INTELIGENCIA POR EJERCICIO
  const currentEx = selectedExercise ? exerciseStats[selectedExercise] : null;
  const repRangePRs = currentEx ? getRepRangePRs(currentEx.entries) : [];

  return (
    <div className="max-w-[1400px] mx-auto px-4 md:px-8 pt-5 md:pt-10 pb-8 select-none">
      <div className="mb-5 md:mb-8 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="text-left">
          <h1 className="text-2xl md:text-4xl font-display font-bold tracking-tight text-white flex items-center gap-3 flex-wrap">
            {activeTab === 'cardio' && <CardioCrown />}
            {activeTab === 'strength' ? 'Análisis de fuerza' : 'Análisis de cardio'}
          </h1>
          <div className="mt-2"><MetalBadge /></div>
        </div>

        <div className="flex flex-col sm:flex-row gap-2 w-full sm:w-auto shrink-0">
        {wrappedMonths.length > 0 && (
          <div className="flex items-center gap-1 p-1 rounded-xl bg-surface border border-line">
            <label htmlFor="wrapped-month-select" className="sr-only">Mes del resumen</label>
            <select
              id="wrapped-month-select"
              value={selectedWrappedMonth}
              onChange={(e) => setWrappedMonth(e.target.value)}
              className="h-8 flex-1 min-w-0 bg-transparent text-xs font-medium text-white px-2 rounded-lg outline-none cursor-pointer"
            >
              {wrappedMonths.map((month) => (
                <option key={month} value={month} className="bg-surface">{monthLabel(month)}</option>
              ))}
            </select>
            <button
              id="wrapped-open"
              type="button"
              onClick={() => setWrappedOpen(true)}
              className="h-8 px-3 rounded-lg bg-accent/10 text-accent text-xs font-semibold flex items-center gap-1.5 cursor-pointer hover:bg-accent/20 transition-colors shrink-0"
            >
              <Sparkles size={14} />
              Ver Wrapped
            </button>
          </div>
        )}

        {/* Tab Toggle Control — compact segmented style matching Análisis / Peso */}
        <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-surface border border-line w-full sm:w-auto shrink-0" role="tablist">
          {[
            { id: 'strength', label: 'Fuerza' },
            { id: 'cardio', label: 'Cardio' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={activeTab === tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`h-8 px-4 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                activeTab === tab.id ? 'bg-surface-3 text-white' : 'text-ink-2 hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
        </div>
      </div>

      <AnimatePresence mode="wait">
        {activeTab === 'strength' ? (
          <motion.div
            key="strength-view"
            className="grid grid-cols-1 lg:grid-cols-12 gap-8 md:gap-12"
          >
            {/* Selector de Ejercicios */}
            <div className="lg:col-span-4 space-y-4 md:space-y-6">
                <div className="sticky top-[72px] md:top-24 z-30 bg-background/50 backdrop-blur-md pb-4 md:pb-0">
                    <div className="relative mb-4">
                        <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-ink-3" size={16} />
                        <input
                            type="text"
                            placeholder="Buscar ejercicio..."
                            value={searchTerm}
                            onChange={(e) => setSearchTerm(e.target.value)}
                            className="w-full bg-surface border border-line p-4 pl-12 rounded-2xl text-base md:text-sm outline-none focus:border-accent transition-all placeholder:text-white/10"
                        />
                    </div>

                    <div className="flex lg:flex-col overflow-x-auto lg:overflow-y-auto lg:max-h-[600px] gap-2 pb-1 md:pb-0 md:pr-2 no-scrollbar text-left">
                        {uniqueExercisesList.map((ex) => (
                            <button
                                key={ex.groupingKey}
                                onClick={() => setSelectedExercise(ex.groupingKey)}
                                className={`whitespace-nowrap lg:whitespace-normal shrink-0 lg:w-full text-left p-4 lg:p-5 rounded-2xl transition-all flex items-center justify-between group cursor-pointer border ${selectedExercise === ex.groupingKey ? 'bg-accent text-black border-accent ' : 'bg-surface text-ink-2 border-line hover:bg-surface-2 hover:border-line'}`}
                            >
                                <div className="pr-4">
                                    <p className={`text-xs font-semibold tracking-tight leading-none ${selectedExercise === ex.groupingKey ? 'text-black' : 'text-white/80'}`}>{toSentenceCase(ex.name)}</p>
                                    <p className={`text-xs mt-2 font-semibold ${selectedExercise === ex.groupingKey ? 'text-black/40' : 'text-white/10'}`}>
                                        {(ex.totalVolume / 1000).toFixed(1)}T <span className="hidden md:inline">Movilizadas</span>
                                    </p>
                                </div>
                                <ChevronRight size={14} className={`hidden lg:block ${selectedExercise === ex.groupingKey ? 'text-black' : 'text-white/10 group-hover:translate-x-1 transition-transform'}`} />
                            </button>
                        ))}
                    </div>
                </div>
            </div>

            {/* Contenido Principal - Gráficos */}
            <div className="lg:col-span-8 space-y-6 md:space-y-10 pb-8 md:pb-0">
                {currentEx ? (
                    <div className="space-y-6 md:space-y-10">
                        {/* Cabecera del Ejercicio — 3 columnas compactas en móvil */}
                        <div className="grid grid-cols-3 gap-2.5 md:gap-8">
                            <Card className="flex flex-col justify-between md:flex-row md:items-center md:justify-start gap-2 md:gap-6 border-accent/20 bg-accent/[0.02] p-3 md:p-6 rounded-2xl text-left">
                                <div className="hidden md:flex p-4 bg-accent/10 rounded-2xl text-accent shrink-0">
                                    <Trophy size={28} />
                                </div>
                                <div className="text-left min-w-0">
                                    <p className="text-[11px] md:text-xs font-semibold text-ink-2 mb-1.5 leading-tight">Récord Absoluto</p>
                                    <p className="num text-xl sm:text-2xl md:text-4xl font-display font-semibold leading-none">{currentEx.maxWeight}<span className="text-xs md:text-base text-ink-3 ml-1 md:ml-2 font-sans font-bold">KG</span></p>
                                </div>
                            </Card>
                            <Card className="flex flex-col justify-between md:flex-row md:items-center md:justify-start gap-2 md:gap-6 border-accent/40 bg-accent/[0.05] p-3 md:p-6 rounded-2xl text-left">
                                <div className="hidden md:flex p-4 bg-accent/20 rounded-2xl text-accent shrink-0">
                                    <TrendingUp size={28} />
                                </div>
                                <div className="text-left min-w-0">
                                    <p className="text-[11px] md:text-xs font-semibold text-accent/60 mb-1.5 leading-tight">1RM Estimado</p>
                                    <p className="num text-xl sm:text-2xl md:text-4xl font-display font-semibold leading-none">{Math.round(currentEx.max1RM)}<span className="text-xs md:text-base text-accent/40 ml-1 md:ml-2 font-sans font-bold">KG</span></p>
                                </div>
                            </Card>
                            <Card className="flex flex-col justify-between md:flex-row md:items-center md:justify-start gap-2 md:gap-6 border-line bg-surface p-3 md:p-6 rounded-2xl text-left">
                                <div className="hidden md:flex p-4 bg-surface-2 rounded-2xl text-ink-3 shrink-0">
                                    <Activity size={28} />
                                </div>
                                <div className="text-left min-w-0">
                                    <p className="text-[11px] md:text-xs font-semibold text-ink-2 mb-1.5 leading-tight">Volumen Total</p>
                                    <p className="num text-xl sm:text-2xl md:text-4xl font-display font-semibold leading-none">{(currentEx.totalVolume / 1000).toFixed(1)}<span className="text-xs md:text-base text-ink-3 ml-1 md:ml-2 font-sans font-bold">Ton</span></p>
                                </div>
                            </Card>
                        </div>

                        {/* Mejor peso por rango de repeticiones (sin calentamientos) */}
                        <Card id="rep-range-prs" className="p-0 overflow-hidden rounded-2xl border-line">
                            <div className="p-4 md:p-6 border-b border-line bg-surface flex items-center gap-3 text-left">
                                <div className="p-2 bg-accent/10 rounded-xl">
                                    <Medal size={16} className="text-accent" />
                                </div>
                                <h3 className="text-xs font-semibold text-white/60 leading-none">Récords por rango de repeticiones</h3>
                            </div>
                            <div className="grid grid-cols-3 gap-2 md:gap-4 p-3 md:p-6">
                                {repRangePRs.map((range) => (
                                    <div key={range.id} className="rep-range-pr rounded-xl bg-surface-2 p-3 md:p-4 text-left min-w-0" data-range={range.id}>
                                        <p className="text-[11px] md:text-xs font-semibold text-ink-2">{range.label}</p>
                                        {range.best ? (
                                             <>
                                                <p className="num text-xl md:text-3xl font-display font-semibold leading-none mt-2">
                                                    {range.best.weight}<span className="text-xs md:text-sm text-ink-3 ml-1 font-sans font-bold">KG</span>
                                                </p>
                                                <p className="num text-xs text-ink-2 mt-1.5">× {range.best.reps} · {formatDateId(range.best.dateId)}</p>
                                            </>
                                        ) : (
                                            <p className="text-sm text-ink-3 mt-2">Sin series</p>
                                        )}
                                    </div>
                                ))}
                            </div>
                        </Card>

                        {/* Gráfico de Progresión de Peso */}
                        <Card className="p-0 overflow-hidden rounded-2xl border-line">
                            <div className="p-4 md:p-6 border-b border-line bg-surface flex flex-wrap justify-between items-center gap-3 text-left">
                                <div className="flex items-center gap-3">
                                    <div className="p-2 bg-accent/10 rounded-xl">
                                        <Target size={16} className="text-accent" />
                                    </div>
                                    <h3 className="text-xs font-semibold text-white/60 leading-none">Carga Máxima</h3>
                                </div>
                                <div className="flex items-center gap-4 text-xs text-ink-2">
                                    <span className="flex items-center gap-1.5">
                                        <span className="w-3.5 h-0.5 bg-accent rounded-full inline-block" aria-hidden="true" />
                                        <span>1RM Estimado</span>
                                    </span>
                                    <span className="flex items-center gap-1.5">
                                        <span className="w-3.5 border-t-2 border-dashed border-white/40 inline-block" aria-hidden="true" />
                                        <span>Peso Máx</span>
                                    </span>
                                    <Badge variant="primary" className="hidden md:block">Evolución de Fuerza</Badge>
                                </div>
                            </div>
                            <div className="p-4 md:p-10 h-[350px] md:h-[500px]">
                                <ResponsiveContainer width="100%" height="100%" minWidth={1} minHeight={1}>
                                    <AreaChart data={currentEx.history} margin={{ top: 10, right: 10, left: -8, bottom: 0 }}>
                                        <defs>
                                            <linearGradient id="colorWeight" x1="0" y1="0" x2="0" y2="1">
                                                <stop offset="5%" stopColor="#ffffff" stopOpacity={0.1}/>
                                                <stop offset="95%" stopColor="#ffffff" stopOpacity={0}/>
                                            </linearGradient>
                                            <linearGradient id="color1RM" x1="0" y1="0" x2="0" y2="1">
                                                <stop offset="5%" stopColor="var(--color-accent)" stopOpacity={0.3}/>
                                                <stop offset="95%" stopColor="var(--color-accent)" stopOpacity={0}/>
                                            </linearGradient>
                                        </defs>
                                        <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.03)" vertical={false} />
                                        <XAxis dataKey="date" stroke="rgba(255,255,255,0.2)" fontSize={11} tick={{ fontSize: 11 }} tickLine={false} axisLine={false} dy={10} interval="preserveStartEnd" minTickGap={24} />
                                        <YAxis stroke="rgba(255,255,255,0.2)" fontSize={11} tick={{ fontSize: 11 }} tickLine={false} axisLine={false} domain={['dataMin - 10', 'dataMax + 10']} width={36} />
                                        <Tooltip content={<CustomTooltip />} />
                                        <Area isAnimationActive animationDuration={700} animationEasing="ease-out" type="monotone" dataKey="theoretical1RM" name="1RM Estimado" stroke="var(--color-accent)" fillOpacity={1} fill="url(#color1RM)" strokeWidth={3} />
                                        <Area isAnimationActive animationDuration={700} animationEasing="ease-out" type="monotone" dataKey="weight" name="Peso Máx" stroke="rgba(255,255,255,0.35)" fillOpacity={1} fill="url(#colorWeight)" strokeWidth={2} strokeDasharray="5 5" />
                                    </AreaChart>
                                </ResponsiveContainer>
                            </div>
                        </Card>

                        {/* Comparativa de Volumen por Sesión */}
                        <Card className="p-0 overflow-hidden rounded-2xl border-line">
                            <div className="p-4 md:p-6 border-b border-line bg-surface text-left">
                                <div className="flex items-center gap-4">
                                    <div className="p-2 bg-surface-2 rounded-xl">
                                        <Activity size={16} className="text-ink-2" />
                                    </div>
                                    <h3 className="text-xs font-semibold text-white/60 leading-none">Volumen por Sesión</h3>
                                </div>
                            </div>
                            <div className="p-4 md:p-10 h-[220px] md:h-[280px]">
                                <ResponsiveContainer width="100%" height="100%" minWidth={1} minHeight={1}>
                                    <BarChart data={currentEx.history} margin={{ top: 0, right: 0, left: -10, bottom: 0 }}>
                                        <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.03)" vertical={false} />
                                        <XAxis dataKey="date" hide />
                                        <YAxis stroke="rgba(255,255,255,0.2)" fontSize={11} tick={{ fontSize: 11 }} tickLine={false} axisLine={false} width={40} tickFormatter={(v) => (v >= 1000 ? `${(v / 1000).toFixed(1)}k` : v)} />
                                        <Tooltip content={<CustomTooltip />} cursor={{ fill: 'rgba(255,255,255,0.05)' }} />
                                        <Bar isAnimationActive animationDuration={700} animationEasing="ease-out" dataKey="volume" name="volumen" fill="rgba(255,255,255,0.05)" radius={[6, 6, 0, 0]} />
                                    </BarChart>
                                </ResponsiveContainer>
                            </div>
                        </Card>
                    </div>
                ) : (
                    <div className="h-full flex flex-col items-center justify-center text-white/5 py-14 text-left">
                        <Dumbbell size={80} md:size={120} className="mb-8 opacity-10" />
                        <p className="text-xs md:text-sm font-semibold text-center px-6">Selecciona inteligencia para analizar</p>
                    </div>
                )}
                <Suspense fallback={null}>
                    <RelativeStrengthCard />
                </Suspense>
            </div>
          </motion.div>
        ) : (
          <motion.div
            key="cardio-view"
            className="grid grid-cols-1 lg:grid-cols-12 gap-8 md:gap-12"
          >
            {/* Left Column: Cardio Type Selector */}
            <div className="lg:col-span-4 space-y-4 md:space-y-6">
              <div className="sticky top-[72px] md:top-24 z-30 bg-background/50 backdrop-blur-md pb-4 md:pb-0">
                <div className="relative mb-6">
                  <p className="text-xs font-semibold text-ink-2 mb-3">Filtro de Cardio</p>
                </div>

                <div className="flex lg:flex-col overflow-x-auto lg:overflow-y-auto lg:max-h-[600px] gap-2 pb-1 md:pb-0 md:pr-2 no-scrollbar text-left">
                  {uniqueCardioTypes.map((type) => (
                    <button
                      key={type}
                      onClick={() => setSelectedCardioType(type)}
                      className={`whitespace-nowrap lg:whitespace-normal shrink-0 lg:w-full text-left p-4 lg:p-5 rounded-2xl transition-all flex items-center justify-between group cursor-pointer border ${selectedCardioType === type ? 'bg-accent text-black border-accent ' : 'bg-surface text-ink-2 border-line hover:bg-surface-2 hover:border-line'}`}
                    >
                      <div className="pr-4">
                        <p className={`text-xs font-semibold tracking-tight leading-none ${selectedCardioType === type ? 'text-black' : 'text-white/80'}`}>{type}</p>
                        <p className={`text-xs mt-2 font-semibold ${selectedCardioType === type ? 'text-black/40' : 'text-white/10'}`}>
                          {cardioSessions.filter(s => type === 'TODOS' || s.type === type).length} Sesiones
                        </p>
                      </div>
                      <ChevronRight size={14} className={`hidden lg:block ${selectedCardioType === type ? 'text-black' : 'text-white/10 group-hover:translate-x-1 transition-transform'}`} />
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Right Column: Cardio Stats Content */}
            <div className="lg:col-span-8 space-y-6 md:space-y-10 pb-8 md:pb-0">
              {cardioSessions.length > 0 ? (
                <div className="space-y-6 md:space-y-10">
                  {/* Summary Cards */}
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-4 md:gap-6">
                    <Card className="flex flex-col items-center justify-center p-6 border-line bg-surface text-center rounded-2xl md:rounded-[1.5rem]">
                      <div className="p-3 bg-accent/10 rounded-2xl text-accent mb-3">
                        <Timer size={20} />
                      </div>
                      <p className="text-xs font-semibold text-ink-2 mb-1">Duración Total</p>
                      <p className="text-xl md:text-2xl font-display font-semibold leading-none ">{cardioTotals.duration}<span className="text-xs text-ink-3 ml-1 font-sans font-bold">Min</span></p>
                    </Card>

                    <Card className="flex flex-col items-center justify-center p-6 border-line bg-surface text-center rounded-2xl md:rounded-[1.5rem]">
                      <div className="p-3 bg-accent/10 rounded-2xl text-accent mb-3">
                        <Compass size={20} />
                      </div>
                      <p className="text-xs font-semibold text-ink-2 mb-1">Distancia Total</p>
                      <p className="text-xl md:text-2xl font-display font-semibold leading-none ">{cardioTotals.distance}<span className="text-xs text-ink-3 ml-1 font-sans font-bold">KM</span></p>
                    </Card>

                    <Card className="flex flex-col items-center justify-center p-6 border-line bg-surface text-center rounded-2xl md:rounded-[1.5rem]">
                      <div className="p-3 bg-accent/10 rounded-2xl text-accent mb-3">
                        <Flame size={20} />
                      </div>
                      <p className="text-xs font-semibold text-ink-2 mb-1">Calorías Total</p>
                      <p className="text-xl md:text-2xl font-display font-semibold leading-none ">{cardioTotals.calories}<span className="text-xs text-ink-3 ml-1 font-sans font-bold">Kcal</span></p>
                    </Card>

                    <Card className="flex flex-col items-center justify-center p-6 border-line bg-surface text-center rounded-2xl md:rounded-[1.5rem]">
                      <div className="p-3 bg-accent/10 rounded-2xl text-accent mb-3">
                        {selectedCardioType === 'Caminar' || selectedCardioType === 'TODOS' && cardioTotals.steps > 0 ? (
                          <Footprints size={20} />
                        ) : (
                          <Heart size={20} />
                        )}
                      </div>
                      {selectedCardioType === 'Caminar' || selectedCardioType === 'TODOS' && cardioTotals.steps > 0 ? (
                        <>
                          <p className="text-xs font-semibold text-ink-2 mb-1">Pasos Totales</p>
                          <p className="text-xl md:text-2xl font-display font-semibold leading-none ">{(cardioTotals.steps / 1000).toFixed(1)}<span className="text-xs text-ink-3 ml-1 font-sans font-bold">K</span></p>
                        </>
                      ) : (
                        <>
                          <p className="text-xs font-semibold text-ink-2 mb-1">Pulso Promedio</p>
                          <p className="text-xl md:text-2xl font-display font-semibold leading-none ">{cardioTotals.avgHeartRate > 0 ? cardioTotals.avgHeartRate : '--'}<span className="text-xs text-ink-3 ml-1 font-sans font-bold">Ppm</span></p>
                        </>
                      )}
                    </Card>
                  </div>

                  {/* Cardio Timeline Area Chart */}
                  <Card className="p-0 overflow-hidden rounded-2xl border-line">
                    <div className="p-4 md:p-6 border-b border-line bg-surface flex justify-between items-center text-left">
                      <div className="flex items-center gap-4">
                        <div className="p-2 bg-accent/10 rounded-xl">
                          <Activity size={16} className="text-accent" />
                        </div>
                        <h3 className="text-xs font-semibold text-white/60 leading-none">Evolución de Cardio ({selectedCardioType})</h3>
                      </div>
                      <Badge variant="primary">Volumen y Distancia</Badge>
                    </div>
                    <div className="p-4 md:p-10 h-[350px] md:h-[500px]">
                      {cardioTimeline.length > 0 ? (
                        <ResponsiveContainer width="100%" height="100%" minWidth={1} minHeight={1}>
                          <AreaChart data={cardioTimeline} margin={{ top: 10, right: 10, left: -8, bottom: 0 }}>
                            <defs>
                              <linearGradient id="colorCardioDuration" x1="0" y1="0" x2="0" y2="1">
                                <stop offset="5%" stopColor="var(--color-accent)" stopOpacity={0.25}/>
                                <stop offset="95%" stopColor="var(--color-accent)" stopOpacity={0}/>
                              </linearGradient>
                            </defs>
                            <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.03)" vertical={false} />
                            <XAxis dataKey="name" stroke="rgba(255,255,255,0.2)" fontSize={11} tick={{ fontSize: 11 }} tickLine={false} axisLine={false} dy={10} interval="preserveStartEnd" minTickGap={24} />
                            <YAxis stroke="rgba(255,255,255,0.2)" fontSize={11} tick={{ fontSize: 11 }} tickLine={false} axisLine={false} width={36} />
                            <Tooltip
                              content={<CustomTooltip />}
                              contentStyle={{ backgroundColor: '#0A0A0A', borderColor: 'rgba(255,255,255,0.1)' }}
                            />
                            <Area isAnimationActive animationDuration={700} animationEasing="ease-out" type="monotone" dataKey="duration" name="Duración (min)" stroke="var(--color-accent)" fillOpacity={1} fill="url(#colorCardioDuration)" strokeWidth={3} />
                            <Area isAnimationActive animationDuration={700} animationEasing="ease-out" type="monotone" dataKey="distance" name="Distancia (km)" stroke="rgba(255,255,255,0.4)" fill="none" strokeWidth={2} strokeDasharray="5 5" />
                          </AreaChart>
                        </ResponsiveContainer>
                      ) : (
                        <div className="h-full flex flex-col items-center justify-center text-white/10 text-center py-20">
                          <Calendar size={48} className="mb-4 opacity-20" />
                          <p className="text-xs font-semibold text-ink-2">Sin datos para graficar</p>
                        </div>
                      )}
                    </div>
                  </Card>

                  {/* Recent Sessions History table */}
                  <Card className="p-0 overflow-hidden rounded-2xl border-line bg-surface">
                    <div className="p-6 border-b border-line bg-surface text-left flex justify-between items-center">
                      <div className="flex items-center gap-3">
                        <Calendar size={16} className="text-ink-2" />
                        <h3 className="text-xs font-semibold text-white/60 leading-none">Sesiones Recientes</h3>
                      </div>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs md:text-sm">
                        <thead>
                          <tr className="border-b border-line text-xs font-semibold text-ink-3 bg-surface">
                            <th className="py-4 px-6">Fecha</th>
                            <th className="py-4 px-6">Tipo</th>
                            <th className="py-4 px-6 text-right">Duración</th>
                            <th className="py-4 px-6 text-right">Distancia</th>
                            <th className="py-4 px-6 text-right">Calorías</th>
                          </tr>
                        </thead>
                        <tbody>
                          {filteredCardioSessions.slice(0, 10).map((session, index) => (
                            <tr key={session.id || index} className="border-b border-line hover:bg-surface transition-all">
                              <td className="py-4 px-6 font-bold text-white/80">{session.fullDate}</td>
                              <td className="py-4 px-6">
                                <Badge variant="muted" className="text-xs font-semibold ">{session.type}</Badge>
                              </td>
                              <td className="py-4 px-6 text-right font-display text-white/90">{session.duration} min</td>
                              <td className="py-4 px-6 text-right font-display text-accent">{session.distance > 0 ? `${session.distance} km` : '--'}</td>
                              <td className="py-4 px-6 text-right font-display text-white/60">{session.calories > 0 ? `${session.calories} kcal` : '--'}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </Card>
                </div>
              ) : (
                <div className="h-full flex flex-col items-center justify-center text-white/5 py-14 text-left">
                  <Compass size={80} md:size={120} className="mb-8 opacity-10" />
                  <p className="text-xs md:text-sm font-semibold text-center px-6">No hay sesiones de cardio registradas</p>
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {wrappedOpen && selectedWrappedMonth && (
        <Suspense fallback={null}>
          <WrappedStories monthId={selectedWrappedMonth} onClose={() => setWrappedOpen(false)} />
        </Suspense>
      )}
    </div>
  );
};

export default StatsView;
