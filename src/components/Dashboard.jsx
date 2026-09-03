import React, { useState, useEffect } from 'react';
import { Zap, PieChart, TrendingUp, BarChart3, Flame, Plus, Trophy, ChevronRight, Lock, Target, Dumbbell, Activity, UploadCloud, ShieldCheck } from 'lucide-react';
import { motion } from 'framer-motion';
import { doc, getDoc } from 'firebase/firestore';
import { db, auth } from '../firebase';
import StatsView from './StatsView';
import { Card } from './ui/Card';
import { Button } from './ui/Button';
import { Badge } from './ui/Badge';
import { useDashboardMetrics } from '../hooks/useDashboardMetrics';
import { useStreakProtections } from '../hooks/useStreakProtections';
import { getAssignedRoutineIdForDate } from '../utils/routineUtils';
import SingleUseImportModal from './workout-logger/SingleUseImportModal';
import ProtectStreakModal from './streak/ProtectStreakModal';

/* ─── Quick stat pill ─────────────────────────────────────────────────── */
const QuickStat = ({ label, value, unit, icon: Icon, color = 'accent' }) => {
    const iconStyle = {
        accent: 'bg-accent/10 text-accent',
        orange: 'bg-orange-500/10 text-orange-500',
    };
    return (
        <div className="quick-stat-card md:gap-4 md:p-5">
            <div className={`p-2.5 rounded-xl flex-shrink-0 ${iconStyle[color] ?? iconStyle.accent}`}>
                <Icon size={18} />
            </div>
            <div className="min-w-0">
                <p className="text-xs md:text-sm font-black text-white/25 uppercase tracking-widest mb-1 truncate">{label}</p>
                <p className="text-2xl md:text-4xl font-display font-black italic leading-none">
                    {value}{' '}
                    <span className="text-xs md:text-sm font-sans text-white/20 not-italic">{unit}</span>
                </p>
            </div>
        </div>
    );
};

/* ─── Hero ────────────────────────────────────────────────────────────── */
const DashboardHero = ({ onNavigate, onViewChange, metrics, todaysRoutine }) => {
    const userName = auth.currentUser?.displayName?.split(' ')[0] || 'Atleta';

    const today = new Date();
    const days = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
    const months = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
    const dateStr = `${days[today.getDay()]} ${today.getDate()} ${months[today.getMonth()]}`;

    return (
        <motion.header
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            className="mb-10 md:mb-16"
        >
            {/* Date + streak badge */}
            <div className="flex items-center justify-between mb-6">
                <div className="flex items-center gap-2">
                    <Zap size={14} className="text-accent" />
                    <span className="text-xs md:text-sm font-black tracking-[0.3em] uppercase text-white/30">{dateStr}</span>
                </div>
                {metrics.currentStreak > 0 && (
                    <motion.div
                        initial={{ opacity: 0, scale: 0.85 }}
                        animate={{ opacity: 1, scale: 1 }}
                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-orange-500/10 border border-orange-500/20"
                    >
                        <Flame
                            size={14}
                            className={`text-orange-500 ${metrics.currentStreak > 2 ? 'animate-pulse' : ''}`}
                        />
                        <span className="text-xs md:text-sm font-black text-orange-500 uppercase tracking-widest">
                            {metrics.currentStreak} días de racha
                        </span>
                    </motion.div>
                )}
            </div>

            {/* Greeting + desktop CTAs */}
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-8 md:mb-10">
                <div>
                    <p className="text-white/20 font-display font-black text-base md:text-lg uppercase tracking-[0.15em] italic mb-2">
                        Listo para entrenar,
                    </p>
                    <h1 className="text-5xl md:text-8xl font-display font-black leading-[0.85] tracking-tighter bg-zenith-gradient bg-clip-text text-transparent uppercase py-1">
                        {userName}.
                    </h1>
                </div>

                <div className="hidden md:flex flex-shrink-0 gap-3 items-center">
                    {todaysRoutine && (
                        <Button
                            onClick={() => onNavigate({ routine: todaysRoutine })}
                            className="px-10 py-8 text-lg font-black italic shadow-[0_15px_40px_rgba(var(--accent-rgb),0.3)] bg-accent text-black border-none"
                            icon={Zap}
                        >
                            HOY: {todaysRoutine.name}
                        </Button>
                    )}
                    <Button
                        onClick={() => onNavigate()}
                        variant={todaysRoutine ? 'secondary' : 'primary'}
                        className={`px-10 py-8 text-lg font-black italic ${
                            !todaysRoutine
                                ? 'shadow-[0_15px_40px_rgba(var(--accent-rgb),0.3)] bg-accent text-black border-none'
                                : ''
                        }`}
                        icon={todaysRoutine ? null : Zap}
                    >
                        {todaysRoutine ? 'FUERZA LIBRE' : 'FUERZA'}
                    </Button>
                    <Button
                        onClick={() => onViewChange('cardio')}
                        variant="secondary"
                        className="px-10 py-8 text-lg font-black italic"
                        icon={Activity}
                    >
                        CARDIO
                    </Button>
                </div>
            </div>

            {/* Quick stats row */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                <QuickStat label="Racha actual" value={metrics.currentStreak} unit="días" icon={Flame} color="orange" />
                <QuickStat label="Sesiones" value={metrics.sessionsWeek} unit="esta semana" icon={Dumbbell} />
                <QuickStat label="Series efectivas" value={metrics.effectiveSetsWeek} unit="RPE 8+" icon={TrendingUp} />
                <QuickStat label="Consistencia" value={`${metrics.consistencyScore}%`} unit="meta" icon={Target} />
            </div>
        </motion.header>
    );
};

/* ─── Weekly summary ──────────────────────────────────────────────────── */
const WeeklySummaryCard = ({ metrics, onProtectDay }) => (
    <Card className="border-accent/10 bg-gradient-to-br from-white/[0.03] to-transparent p-8 md:p-10 rounded-3xl md:rounded-[2.5rem]">
        <div className="flex justify-between items-center mb-8">
            <h2 className="text-xs md:text-sm font-black text-white/30 tracking-[0.3em] uppercase">META SEMANAL</h2>
            <Badge variant="primary" className="text-xs font-black">EN CURSO</Badge>
        </div>

        <div className="space-y-8 md:space-y-10">
            <div role="progressbar" aria-valuenow={metrics.consistencyScore} aria-valuemin="0" aria-valuemax="100">
                <div className="flex justify-between text-xs md:text-sm font-black uppercase mb-4 tracking-widest">
                    <span className="text-white/30 font-bold italic">Progreso</span>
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
                    <p className="text-xs font-black text-white/20 uppercase mb-2 tracking-widest">Hechas</p>
                    <p className="text-3xl md:text-4xl font-display font-black italic">{metrics.sessionsWeek}</p>
                </div>
                <div className="text-center border-x border-white/5">
                    <p className="text-xs font-black text-white/20 uppercase mb-2 tracking-widest">Meta</p>
                    <p className="text-3xl md:text-4xl font-display font-black text-white/30 italic">{metrics.targetSessions}</p>
                </div>
                <div className="text-center">
                    <p className="text-xs font-black text-white/20 uppercase mb-2 tracking-widest">Restan</p>
                    <p className="text-3xl md:text-4xl font-display font-black text-accent italic">
                        {Math.max(metrics.targetSessions - metrics.sessionsWeek, 0)}
                    </p>
                </div>
            </div>
        </div>

        <div className="mt-8 border-t border-white/5 pt-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3">
                <div className="p-3 bg-orange-500/10 rounded-xl text-orange-500">
                    <Flame size={20} className={metrics.currentStreak > 0 ? 'animate-pulse' : ''} />
                </div>
                <div>
                    <p className="text-xs font-black text-white/30 uppercase tracking-widest">Racha Actual</p>
                    <p className="text-3xl font-display font-black italic">
                        {metrics.currentStreak}{' '}
                        <span className="text-sm font-sans text-white/20 not-italic">Días</span>
                    </p>
                </div>
            </div>

            <div className="flex items-center gap-3">
                {metrics.currentStreak > 2 && (
                    <Badge variant="primary" className="bg-orange-500/20 text-orange-500 border-orange-500/30">
                        ¡ON FIRE!
                    </Badge>
                )}
                <button
                    type="button"
                    onClick={onProtectDay}
                    className="px-4 py-2.5 rounded-xl bg-accent/10 border border-accent/20 hover:bg-accent/20 text-accent font-black text-xs uppercase tracking-wider flex items-center gap-2 transition-all cursor-pointer active:scale-95 shadow-[0_0_15px_rgba(var(--accent-rgb),0.15)]"
                >
                    <ShieldCheck size={16} />
                    <span>Proteger día</span>
                </button>
            </div>
        </div>
    </Card>
);

/* ─── Achievements preview ────────────────────────────────────────────── */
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
                <h2 className="text-xs md:text-sm font-black text-white/30 tracking-[0.3em] uppercase">TUS LOGROS</h2>
            </div>
            <ChevronRight size={16} className="text-white/20 group-hover:text-accent transition-colors" />
        </div>

        <div className="flex items-center gap-4">
            <div className="flex -space-x-3">
                {[1, 2, 3].map((i) => (
                    <div
                        key={i}
                        className="w-10 h-10 rounded-full border-2 border-background bg-white/5 flex items-center justify-center overflow-hidden"
                    >
                        <div className="w-full h-full bg-white/5 flex items-center justify-center">
                            <Lock size={14} className="text-white/10" />
                        </div>
                    </div>
                ))}
            </div>
            <p className="text-xs md:text-sm font-black text-accent uppercase tracking-widest leading-tight">
                Ver sala de trofeos
            </p>
        </div>
    </Card>
);

/* ─── Dashboard ───────────────────────────────────────────────────────── */
const Dashboard = ({ onNavigate, onViewChange }) => {
    const { protections, protectionsMap, addProtection, updateProtection, deleteProtection } = useStreakProtections();
    const { metrics, loading } = useDashboardMetrics(protections);
    const [todaysRoutine, setTodaysRoutine] = useState(null);
    const [isMobileTrainingMenuOpen, setIsMobileTrainingMenuOpen] = useState(false);
    const [protectModalOpen, setProtectModalOpen] = useState(false);

    useEffect(() => {
        const fetchTodaysRoutine = async () => {
            if (!auth.currentUser) return;
            try {
                const planRef = doc(db, 'weekly_plans', auth.currentUser.uid);
                const planSnap = await getDoc(planRef);
                if (planSnap.exists()) {
                    const planData = planSnap.data();
                    const routineId = getAssignedRoutineIdForDate(planData, new Date());
                    if (routineId) {
                        const routineSnap = await getDoc(doc(db, 'routines', routineId));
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

    const [showSingleUseModal, setShowSingleUseModal] = useState(false);

    if (loading && metrics.effectiveSetsWeek === 0) return null;

    return (
        <div className="max-w-[1600px] mx-auto px-4 md:px-[5%] pt-8 pb-32 md:pt-16 md:pb-40 select-none">
            <DashboardHero onNavigate={onNavigate} onViewChange={onViewChange} metrics={metrics} todaysRoutine={todaysRoutine} />

            {/* Mobile Training FAB Dropdown */}
            <div className="md:hidden fixed bottom-28 left-6 z-[160]">
                {/* Backdrop */}
                {isMobileTrainingMenuOpen && (
                    <div 
                        className="fixed inset-0 z-[-1]" 
                        onClick={() => setIsMobileTrainingMenuOpen(false)}
                    />
                )}
                
                <div className="flex flex-col items-start gap-3 relative">
                    {/* Menu items */}
                    {isMobileTrainingMenuOpen && (
                        <div className="flex flex-col items-start gap-2 absolute bottom-full mb-3 left-0 w-[220px] animate-in fade-in slide-in-from-bottom-4 duration-200 origin-bottom-left">
                            {todaysRoutine && (
                                <button
                                    onClick={() => {
                                        setIsMobileTrainingMenuOpen(false);
                                        onNavigate({ routine: todaysRoutine });
                                    }}
                                    className="w-full px-5 h-14 rounded-2xl bg-accent text-black flex items-center justify-start gap-3 shadow-xl active:scale-95 transition-transform cursor-pointer"
                                >
                                    <Zap size={20} fill="currentColor" />
                                    <span className="font-black text-xs uppercase tracking-widest truncate">
                                        HOY: {todaysRoutine.name}
                                    </span>
                                </button>
                            )}
                            <button
                                onClick={() => {
                                    setIsMobileTrainingMenuOpen(false);
                                    onNavigate();
                                }}
                                className="w-full px-5 h-14 rounded-2xl bg-[#1A1A1A]/90 backdrop-blur-xl border border-white/10 text-white flex items-center justify-start gap-3 shadow-xl active:scale-95 transition-transform cursor-pointer"
                            >
                                <Dumbbell size={20} />
                                <span className="font-black text-xs uppercase tracking-widest truncate">
                                    FUERZA LIBRE
                                </span>
                            </button>
                            <button
                                onClick={() => {
                                    setIsMobileTrainingMenuOpen(false);
                                    onViewChange('cardio');
                                }}
                                className="w-full px-5 h-14 rounded-2xl bg-[#1A1A1A]/90 backdrop-blur-xl border border-white/10 text-white flex items-center justify-start gap-3 shadow-xl active:scale-95 transition-transform cursor-pointer"
                            >
                                <Activity size={20} />
                                <span className="font-black text-xs uppercase tracking-widest truncate">
                                    CARDIO
                                </span>
                            </button>
                            <button
                                onClick={() => {
                                    setIsMobileTrainingMenuOpen(false);
                                    setShowSingleUseModal(true);
                                }}
                                className="w-full px-5 h-14 rounded-2xl bg-[#1A1A1A]/90 backdrop-blur-xl border border-accent/40 text-accent flex items-center justify-start gap-3 shadow-xl active:scale-95 transition-transform cursor-pointer"
                            >
                                <UploadCloud size={20} />
                                <span className="font-black text-xs uppercase tracking-widest truncate">
                                    IMPORTAR (1 USO)
                                </span>
                            </button>
                        </div>
                    )}

                    {/* Main Trigger FAB */}
                    <button
                        onClick={() => setIsMobileTrainingMenuOpen(!isMobileTrainingMenuOpen)}
                        className={`w-14 h-14 rounded-full flex items-center justify-center shadow-[0_15px_40px_rgba(var(--accent-rgb),0.5)] active:scale-90 transition-all duration-300 ${isMobileTrainingMenuOpen ? 'bg-white/20 text-white rotate-45 backdrop-blur-md border border-white/10' : 'bg-accent text-black'}`}
                    >
                        {isMobileTrainingMenuOpen ? <Plus size={26} /> : <Zap size={24} fill="currentColor" />}
                    </button>
                </div>
            </div>

            <SingleUseImportModal
                isOpen={showSingleUseModal}
                onClose={() => setShowSingleUseModal(false)}
                onStartSingleUseWorkout={(workoutData) => onNavigate({ routine: workoutData })}
            />

            <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 md:gap-12 pb-32 md:pb-0" role="main">
                <aside className="xl:col-span-4 space-y-6 md:space-y-12 order-first md:order-last">
                    <WeeklySummaryCard metrics={metrics} onProtectDay={() => setProtectModalOpen(true)} />
                    <AchievementsPreview onViewChange={onViewChange} />

                    <Card className="p-0 overflow-hidden min-h-[350px] md:min-h-[450px] rounded-3xl md:rounded-[2.5rem] border-white/5 bg-white/[0.01]">
                        <div className="p-6 md:p-8 flex items-center gap-4 border-b border-white/5 bg-white/[0.02]">
                            <div className="p-2 bg-accent/10 rounded-xl">
                                <PieChart size={16} className="text-accent" />
                            </div>
                            <h2 className="section-label">Equilibrio Muscular</h2>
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
                                <h2 className="section-label leading-tight">Tendencia de Carga Histórica</h2>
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
                            <h2 className="section-label">Consistencia Semanal</h2>
                        </div>
                        <div className="p-4 md:p-10 h-[250px] md:h-[320px]">
                            <StatsView embed type="frequency" />
                        </div>
                    </Card>
                </section>
            </div>

            <ProtectStreakModal
                isOpen={protectModalOpen}
                onClose={() => setProtectModalOpen(false)}
                existingProtectionsMap={protectionsMap}
                onSave={async ({ date, reason, notes, isEditing }) => {
                    if (isEditing) {
                        await updateProtection({ date, reason, notes });
                    } else {
                        await addProtection({ date, reason, notes });
                    }
                }}
                onDelete={async (date) => {
                    await deleteProtection(date);
                }}
            />
        </div>
    );
};

export default Dashboard;
