import React, { useState, useEffect } from 'react';
import { Zap, PieChart, TrendingUp, BarChart3, Flame, Plus, Trophy, ChevronRight, Lock } from 'lucide-react';
import { motion } from 'framer-motion';
import { doc, getDoc, collection, query, where, getDocs } from 'firebase/firestore';
import { db, auth } from '../firebase';
import StatsView from './StatsView';
import { Card } from './ui/Card';
import { Button } from './ui/Button';
import { Badge } from './ui/Badge';
import { useDashboardMetrics } from '../hooks/useDashboardMetrics';

const DashboardHero = ({ onNavigate }) => {
    const [todaysRoutine, setTodaysRoutine] = useState(null);

    useEffect(() => {
        const fetchTodaysRoutine = async () => {
            if (!auth.currentUser) return;
            try {
                const planRef = doc(db, 'weekly_plans', auth.currentUser.uid);
                const planSnap = await getDoc(planRef);
                if (planSnap.exists()) {
                    const planData = planSnap.data();
                    const todayIndex = new Date().getDay(); // 0 is Sunday, 1 is Monday...
                    const routineId = planData[todayIndex];
                    
                    if (routineId) {
                        const routineRef = doc(db, 'routines', routineId);
                        const routineSnap = await getDoc(routineRef);
                        if (routineSnap.exists()) {
                            setTodaysRoutine({ id: routineSnap.id, ...routineSnap.data() });
                        }
                    }
                }
            } catch (err) {
                console.error("Error fetching today's routine:", err);
            }
        };
        fetchTodaysRoutine();
    }, []);

    return (
        <motion.header 
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            className="mb-12 md:mb-20 flex flex-col md:flex-row md:items-end justify-between gap-8"
        >
            <div className="flex-1 text-center md:text-left">
                <div className="flex items-center justify-center md:justify-start gap-2 mb-4">
                    <Zap size={14} className="text-accent" />
                    <Badge variant="muted" className="text-[0.55rem] md:text-xs tracking-[0.2em] font-black uppercase">Resumen Global</Badge>
                </div>
                <h1 className="text-5xl md:text-9xl font-display font-black leading-[0.85] tracking-tighter bg-zenith-gradient bg-clip-text text-transparent uppercase py-1">
                    ESTADO DE<br/>PROGRESO.
                </h1>
            </div>
            <div className="hidden md:flex flex-shrink-0 gap-4">
                {todaysRoutine && (
                    <Button 
                        onClick={() => onNavigate({ routine: todaysRoutine })} 
                        className="px-12 py-8 text-lg font-black italic shadow-[0_20px_50px_rgba(var(--accent-rgb),0.3)] bg-accent text-black border-none" 
                        icon={Zap}
                    >
                        EMPEZAR: {todaysRoutine.name}
                    </Button>
                )}
                <Button 
                    onClick={() => onNavigate()} 
                    variant={todaysRoutine ? "secondary" : "primary"}
                    className={`px-12 py-8 text-lg font-black italic ${!todaysRoutine ? 'shadow-[0_20px_50px_rgba(var(--accent-rgb),0.3)] bg-accent text-black border-none' : 'bg-white/5 text-white/60 border-white/10 hover:bg-white/10 hover:text-white'}`} 
                    icon={todaysRoutine ? null : Zap}
                >
                    {todaysRoutine ? 'SESIÓN LIBRE' : 'NUEVA SESIÓN'}
                </Button>
            </div>
        </motion.header>
    );
};

const WeeklySummaryCard = ({ metrics }) => (
    <Card className="border-accent/10 bg-gradient-to-br from-white/[0.03] to-transparent p-8 md:p-10 rounded-3xl md:rounded-[2.5rem]">
        <div className="flex justify-between items-center mb-10">
            <h2 className="text-[0.65rem] font-black text-white/30 tracking-[0.3em] uppercase">RENDIMIENTO SEMANAL</h2>
            <Badge variant="primary" className="text-[0.5rem] font-black">EN CURSO</Badge>
        </div>
        
        <div className="text-center mb-12">
            <div className="text-7xl md:text-8xl font-display font-black text-white tracking-tighter leading-none italic">{metrics.effectiveSetsWeek}</div>
            <div className="text-[0.6rem] font-black text-accent tracking-[0.4em] mt-4 uppercase leading-tight">Series Efectivas (RPE 8+)</div>
        </div>
        
        <div className="space-y-8 md:space-y-12">
            <div role="progressbar" aria-valuenow={metrics.consistencyScore} aria-valuemin="0" aria-valuemax="100">
                <div className="flex justify-between text-[0.65rem] font-black uppercase mb-4 tracking-widest">
                    <span className="text-white/30 font-bold italic">Meta Semanal</span>
                    <span className="text-accent">{metrics.consistencyScore}%</span>
                </div>
                <div className="h-2.5 w-full bg-white/5 rounded-full overflow-hidden border border-white/5">
                    <motion.div 
                        initial={{ width: 0 }}
                        animate={{ width: `${metrics.consistencyScore}%` }}
                        className="h-full bg-accent shadow-[0_0_25px_rgba(var(--accent-rgb),0.8)]"
                    />
                </div>
            </div>
            
            <div className="grid grid-cols-3 gap-4 border-t border-white/5 pt-8">
                <div className="text-center">
                    <p className="text-[0.55rem] font-black text-white/20 uppercase mb-2 tracking-widest">Hechas</p>
                    <p className="text-2xl font-display font-black italic">{metrics.sessionsWeek}</p>
                </div>
                <div className="text-center border-x border-white/5">
                    <p className="text-[0.55rem] font-black text-white/20 uppercase mb-2 tracking-widest">Meta</p>
                    <p className="text-2xl font-display font-black text-white/30 italic">{metrics.targetSessions}</p>
                </div>
                <div className="text-center">
                    <p className="text-[0.55rem] font-black text-white/20 uppercase mb-2 tracking-widest">Restan</p>
                    <p className="text-2xl font-display font-black text-accent italic">{Math.max(metrics.targetSessions - metrics.sessionsWeek, 0)}</p>
                </div>
            </div>
        </div>

        <div className="mt-8 border-t border-white/5 pt-8 flex items-center justify-between">
            <div className="flex items-center gap-3">
                <div className="p-3 bg-orange-500/10 rounded-xl text-orange-500">
                    <Flame size={20} className={metrics.currentStreak > 0 ? "animate-pulse" : ""} />
                </div>
                <div>
                    <p className="text-[0.6rem] font-black text-white/30 uppercase tracking-widest">Racha Actual</p>
                    <p className="text-xl font-display font-black italic">{metrics.currentStreak} <span className="text-sm font-sans text-white/20 not-italic">Días</span></p>
                </div>
            </div>
            {metrics.currentStreak > 2 && (
                <Badge variant="primary" className="bg-orange-500/20 text-orange-500 border-orange-500/30">¡ON FIRE!</Badge>
            )}
        </div>
    </Card>
);

const AchievementsPreview = ({ onViewChange }) => (
    <Card 
        onClick={() => onViewChange('achievements')}
        className="p-8 md:p-10 rounded-3xl md:rounded-[2.5rem] border-accent/10 bg-accent/[0.02] cursor-pointer hover:bg-accent/[0.05] transition-all group"
    >
        <div className="flex justify-between items-center mb-6">
            <div className="flex items-center gap-3">
                <div className="p-3 bg-accent/10 rounded-xl text-accent">
                    <Trophy size={20} />
                </div>
                <h2 className="text-[0.65rem] font-black text-white/30 tracking-[0.3em] uppercase">TUS LOGROS</h2>
            </div>
            <ChevronRight size={16} className="text-white/20 group-hover:text-accent transition-colors" />
        </div>
        
        <div className="flex items-center gap-4">
            <div className="flex -space-x-3">
                {[1, 2, 3].map(i => (
                    <div key={i} className="w-10 h-10 rounded-full border-2 border-background bg-white/5 flex items-center justify-center overflow-hidden">
                        <div className="w-full h-full bg-white/5 flex items-center justify-center">
                            <Lock size={14} className="text-white/10" />
                        </div>
                    </div>
                ))}
            </div>
            <p className="text-[0.6rem] font-black text-accent uppercase tracking-widest leading-tight">
                Ver sala de trofeos
            </p>
        </div>
    </Card>
);

const Dashboard = ({ onNavigate, onViewChange }) => {
  const { metrics, loading } = useDashboardMetrics();
  const [todaysRoutine, setTodaysRoutine] = useState(null);

  useEffect(() => {
    const fetchTodaysRoutine = async () => {
        if (!auth.currentUser) return;
        try {
            const planRef = doc(db, 'weekly_plans', auth.currentUser.uid);
            const planSnap = await getDoc(planRef);
            if (planSnap.exists()) {
                const planData = planSnap.data();
                const todayIndex = new Date().getDay(); // 0 is Sunday, 1 is Monday...
                const routineId = planData[todayIndex];
                
                if (routineId) {
                    const routineRef = doc(db, 'routines', routineId);
                    const routineSnap = await getDoc(routineRef);
                    if (routineSnap.exists()) {
                        setTodaysRoutine({ id: routineSnap.id, ...routineSnap.data() });
                    }
                }
            }
        } catch (err) {
            console.error("Error fetching today's routine:", err);
        }
    };
    fetchTodaysRoutine();
  }, []);

  if (loading && metrics.effectiveSetsWeek === 0) return null;

  return (
    <div className="max-w-[1600px] mx-auto px-4 md:px-[5%] py-8 md:py-16 select-none">
      <DashboardHero onNavigate={onNavigate} />

      <div className="md:hidden fixed bottom-28 right-6 z-[160] flex flex-col items-end gap-3">
        {todaysRoutine && (
          <button 
            onClick={() => onNavigate({ routine: todaysRoutine })} 
            className="w-auto px-6 h-16 rounded-2xl bg-accent text-black flex items-center justify-center gap-2 shadow-[0_15px_40px_rgba(var(--accent-rgb),0.5)] active:scale-90 transition-transform"
          >
            <Zap size={24} fill="currentColor" />
            <span className="font-black text-[0.65rem] uppercase tracking-tighter">HOY: {todaysRoutine.name}</span>
          </button>
        )}
        <button 
          onClick={() => onNavigate()} 
          className={`w-14 h-14 rounded-2xl flex items-center justify-center shadow-2xl active:scale-90 transition-transform ${todaysRoutine ? 'bg-white/10 text-white/40 border border-white/10' : 'bg-accent text-black'}`}
        >
          {todaysRoutine ? <Plus size={24} /> : <Zap size={24} fill="currentColor" />}
        </button>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 md:gap-12 pb-24 md:pb-0" role="main">
        <aside className="xl:col-span-4 space-y-6 md:space-y-12 order-first md:order-last">
            <WeeklySummaryCard metrics={metrics} />
            <AchievementsPreview onViewChange={onViewChange} />

            <Card className="p-0 overflow-hidden min-h-[350px] md:min-h-[450px] rounded-3xl md:rounded-[2.5rem] border-white/5 bg-white/[0.01]">
                <div className="p-6 md:p-8 flex items-center gap-4 border-b border-white/5 bg-white/[0.02]">
                    <div className="p-2 bg-accent/10 rounded-xl">
                        <PieChart size={16} className="text-accent" />
                    </div>
                    <h2 className="text-[0.65rem] font-black tracking-[0.2em] text-white/60 uppercase">Equilibrio Muscular</h2>
                </div>
                <div className="p-6 md:p-10 h-[300px] md:h-[350px]">
                    <StatsView embed type="muscle" />
                </div>
            </Card>
        </aside>

        <section className="xl:col-span-8 space-y-6 md:space-y-12">
            <Card className="p-0 overflow-hidden min-h-[400px] md:min-h-[600px] rounded-3xl md:rounded-[2.5rem] border-white/5">
                <div className="p-6 md:p-8 flex justify-between items-center border-b border-white/5 bg-white/[0.02]">
                    <div className="flex items-center gap-4">
                        <div className="p-2 bg-accent/10 rounded-xl">
                            <TrendingUp size={16} className="text-accent" />
                        </div>
                        <h2 className="text-[0.65rem] font-black tracking-[0.2em] text-white/60 uppercase leading-tight">Tendencia de Carga Histórica</h2>
                    </div>
                </div>
                <div className="p-4 md:p-10 h-[350px] md:h-[500px]">
                    <StatsView embed type="volume" />
                </div>
            </Card>

            <Card className="p-0 overflow-hidden rounded-3xl md:rounded-[2.5rem] border-white/5">
                <div className="p-6 md:p-8 flex items-center gap-4 border-b border-white/5 bg-white/[0.02]">
                    <div className="p-2 bg-accent/10 rounded-xl">
                        <BarChart3 size={16} className="text-accent" />
                    </div>
                    <h2 className="text-[0.65rem] font-black tracking-[0.2em] text-white/60 uppercase">Consistencia Semanal</h2>
                </div>
                <div className="p-4 md:p-10 h-[250px] md:h-[320px]">
                    <StatsView embed type="frequency" />
                </div>
            </Card>
        </section>
      </div>
    </div>
  );
};

export default Dashboard;
