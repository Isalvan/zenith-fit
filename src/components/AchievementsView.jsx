import React from 'react';
import { motion } from 'framer-motion';
import { Trophy, Lock, CheckCircle2, TrendingUp, Zap, Flame } from 'lucide-react';
import { Card } from './ui/Card';
import { Badge } from './ui/Badge';

// Assets
import volumeBadge from '../assets/badges/volume.webp';
import streakBadge from '../assets/badges/streak.webp';
import prBadge from '../assets/badges/pr.webp';

import titanBadge from '../assets/badges/titan.webp';
import enduranceBadge from '../assets/badges/endurance.webp';
import chronosBadge from '../assets/badges/chronos.webp';

const ACHIEVEMENTS = [
  { 
    id: 'iron_baptism', 
    name: 'Legión Zenith', 
    desc: 'Total de sesiones completadas.', 
    tiers: [1, 10, 50, 100, 500], 
    icon: chronosBadge,
    color: 'text-accent',
    stackable: true
  },
  { 
    id: 'ton_club', 
    name: 'Leviatán del Volumen', 
    desc: 'Volumen máximo movido en una sesión.', 
    tiers: [2500, 5000, 10000, 20000], 
    unit: 'kg',
    icon: volumeBadge,
    color: 'text-blue-500',
    stackable: true
  },
  { 
    id: 'pr_slayer', 
    name: 'Rompe-Límites', 
    desc: 'Supera tus récords personales.', 
    tiers: [1, 10, 50, 100, 250], 
    icon: prBadge,
    color: 'text-yellow-500',
    stackable: true
  },
  { 
    id: 'weekly_fire', 
    name: 'Fuego Semanal', 
    desc: 'Semanas consecutivas entrenando.', 
    tiers: [4, 12, 24, 52], 
    unit: 'sem',
    icon: streakBadge,
    color: 'text-orange-500',
    stackable: true
  },
  { 
    id: 'heavy_titan', 
    name: 'Titán del Hierro', 
    desc: 'Peso máximo levantado (Cualquier ejercicio).', 
    tiers: [40, 80, 120, 160, 200], 
    unit: 'kg',
    icon: titanBadge,
    color: 'text-red-500',
    stackable: true
  },
  { 
    id: 'iron_forge', 
    name: 'Forja de Hierro', 
    desc: 'Total de series completadas en tu historia.', 
    tiers: [100, 500, 1000, 2500, 5000], 
    unit: 'ser',
    icon: enduranceBadge,
    color: 'text-green-500',
    stackable: true
  }
];

import { onSnapshot, doc } from 'firebase/firestore';
import { db, auth } from '../firebase';
import { syncRetroactiveAchievements } from '../utils/achievementTracker';
import { useWorkouts } from '../context/WorkoutsContext';
import { RefreshCw } from 'lucide-react';

const AchievementsView = () => {
  const [userStats, setUserStats] = React.useState({});
  const [loading, setLoading] = React.useState(true);
  const [isSyncing, setIsSyncing] = React.useState(false);
  const { workouts, loading: workoutsLoading, error: workoutsError } = useWorkouts();
  const syncedUid = React.useRef(null);

  React.useEffect(() => {
    if (!auth.currentUser) return;

    // REAL-TIME REACTIVITY
    const statsRef = doc(db, 'users', auth.currentUser.uid, 'stats', 'achievements');
    const unsubscribe = onSnapshot(statsRef, (snap) => {
      if (snap.exists()) {
        setUserStats(snap.data());
      }
      setLoading(false);
    });

    return () => unsubscribe();
  }, []);

  React.useEffect(() => {
    const uid = auth.currentUser?.uid;
    if (!uid || workoutsLoading || workoutsError || syncedUid.current === uid) return;
    syncedUid.current = uid;

    const performSync = async () => {
      setIsSyncing(true);
      try {
        await syncRetroactiveAchievements(uid, workouts);
      } catch (err) {
        console.error("Auto-sync error:", err);
      } finally {
        setIsSyncing(false);
      }
    };
    performSync();
  }, [workouts, workoutsLoading, workoutsError]);



  const { 
    sessions_total = 0, 
    max_session_volume = 0, 
    prs_beaten_count = 0, 
    weekly_streak_current = 0,
    max_weight_lifted = 0,
    total_sets_lifetime = 0
  } = userStats;

  const getProgressData = (ach) => {
    let current = 0;
    let target = ach.target || 1;

    if (ach.id === 'iron_baptism') current = sessions_total;
    if (ach.id === 'ton_club') current = max_session_volume;
    if (ach.id === 'pr_slayer') current = prs_beaten_count;
    if (ach.id === 'weekly_fire') current = weekly_streak_current;
    if (ach.id === 'heavy_titan') current = max_weight_lifted;
    if (ach.id === 'iron_forge') current = total_sets_lifetime;

    if (ach.stackable) {
      const nextTier = ach.tiers.find(t => t > current) || ach.tiers[ach.tiers.length - 1];
      target = nextTier;
    }

    return { current, target };
  };

  const getRankData = (level) => {
    if (level >= 4) return { name: 'Leyenda', color: 'text-yellow-500', bg: 'bg-yellow-500/10', border: 'border-yellow-500/30' };
    if (level >= 3) return { name: 'Élite', color: 'text-blue-500', bg: 'bg-blue-500/10', border: 'border-blue-500/30' };
    if (level >= 2) return { name: 'Veterano', color: 'text-accent', bg: 'bg-accent/10', border: 'border-accent/30' };
    if (level >= 1) return { name: 'Iniciado', color: 'text-white', bg: 'bg-surface-3', border: 'border-white/20' };
    return { name: 'Bloqueado', color: 'text-ink-3', bg: 'bg-surface-2', border: 'border-line' };
  };

  const getTierColor = (ach, current) => {
    if (!ach.stackable) return 'border-accent/20 bg-accent/[0.03] ';
    const level = ach.tiers.filter(t => current >= t).length;
    if (level >= 4) return 'border-yellow-500/40 bg-yellow-500/[0.03] shadow-[0_0_40px_rgba(234,179,8,0.2)]';
    if (level >= 3) return 'border-blue-500/40 bg-blue-500/[0.03] shadow-[0_0_40px_rgba(59,130,246,0.2)]';
    if (level >= 2) return 'border-accent/40 bg-accent/[0.03] ';
    return 'border-accent/20 bg-accent/[0.03] ';
  };

  if (loading) return (
    <div className="flex justify-center items-center py-20">
      <div className="w-6 h-6 border-2 border-accent/20 border-t-accent rounded-full animate-spin" />
    </div>
  );

  return (
    <motion.div
      className="pb-8 px-4 max-w-7xl mx-auto"
    >
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-6 pt-5 md:pt-10">
        <div className="flex items-center gap-4">
            <div className="w-12 h-12 bg-accent/10 rounded-xl flex items-center justify-center text-accent shrink-0">
                <Trophy size={24} />
            </div>
            <div>
                <h1 className="text-2xl md:text-4xl font-display font-bold tracking-tight text-white">Logros</h1>
                <p className="text-sm text-ink-2 mt-1">Tu sala de trofeos, al día con cada entreno.</p>
            </div>
        </div>
        <div className="flex gap-4">
            <div className={`px-6 py-4 bg-surface-2 border border-line rounded-2xl backdrop-blur-md flex items-center gap-3 transition-all ${isSyncing ? 'opacity-100' : 'opacity-40'}`}>
                <RefreshCw size={14} className={isSyncing ? "animate-spin text-accent" : "text-ink-3"} />
                <span className="text-xs font-semibold ">{isSyncing ? 'Actualizando...' : 'Archivo Sincronizado'}</span>
            </div>
            <div className="px-8 py-4 bg-surface border border-line rounded-2xl backdrop-blur-md">
                <span className="block text-xs font-semibold text-ink-3 mb-1">Logros Completados</span>
                <span className="text-3xl font-display font-semibold text-accent ">{(userStats.unlocked_ids?.length || 0)} <span className="text-xs font-sans text-ink-3 ">/ 12</span></span>
            </div>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 md:gap-8">
        {ACHIEVEMENTS.map((ach) => {
          const { current, target } = getProgressData(ach);
          const tierLevel = ach.stackable ? ach.tiers.filter(t => current >= t).length : (current >= ach.target ? 1 : 0);
          const isUnlocked = tierLevel > 0;
          const progressPct = Math.min((current / target) * 100, 100);
          const rank = getRankData(tierLevel);

          return (
            <motion.div
                key={ach.id}
                transition={{ type: "spring", stiffness: 400, damping: 15 }}
                className="relative h-full group"
            >
                {/* Neon Glow Behind Card for Pro-Max Effect */}
                {isUnlocked && (
                  <div className={`absolute -inset-0.5 rounded-2xl blur-xl opacity-0 group-hover:opacity-40 transition-opacity duration-500 ${tierLevel >= 3 ? 'bg-blue-500' : 'bg-accent'}`} />
                )}

                <Card 
                className={`p-0 h-full flex flex-col relative overflow-hidden transition-all duration-700 bg-[#050505]/80 border-[0.5px] ${isUnlocked ? getTierColor(ach, current) : 'border-line opacity-75'}`}
                >
                {/* Tech Grid Background */}
                <div className="absolute inset-0 opacity-[0.04] pointer-events-none" style={{ backgroundImage: 'radial-gradient(circle at 2px 2px, white 1px, transparent 0)', backgroundSize: '24px 24px' }} />
                
                {/* Glass Highlights */}
                <div className="absolute top-0 inset-x-0 h-[1px] bg-gradient-to-r from-transparent via-white/20 to-transparent opacity-50" />
                <div className="absolute inset-0 bg-gradient-to-b from-white/[0.02] to-transparent pointer-events-none" />
                
                <div className="p-8 flex flex-col items-center flex-1">
                    <div className="relative mb-8 mt-4 w-full flex justify-center">
                        <div className={`absolute inset-0 blur-[60px] opacity-10 group-hover:opacity-30 transition-opacity duration-700 ${ach.id === 'weekly_fire' ? 'bg-orange-500' : 'bg-accent'}`} />
                        
                        <div className="relative">
                            <motion.img 
                                src={ach.icon} 
                                alt={ach.name} 
                                initial={false}
                                animate={isUnlocked ? { 
                                    y: [0, -8, 0],
                                    rotateY: [-5, 5, -5]
                                } : {}}
                                transition={{ duration: 6, repeat: Infinity, ease: "easeInOut" }}
                                className={`w-40 h-40 object-contain relative z-10 transition-all duration-700 ${isUnlocked ? 'drop-shadow-[0_20px_40px_rgba(0,0,0,0.8)] filter-none' : 'brightness-50 contrast-125 opacity-40 grayscale sepia-[0.2]'}`} 
                            />
                            {!isUnlocked && (
                                <div className="absolute inset-0 flex items-center justify-center z-20">
                                    <div className="w-14 h-14 rounded-full bg-black/80 border border-line flex items-center justify-center shadow-2xl backdrop-blur-md">
                                        <Lock size={20} className="text-ink-2" />
                                    </div>
                                </div>
                            )}
                        </div>
                    </div>

                    <div className="flex-1 w-full flex flex-col justify-between z-10">
                        <div className="mb-6 text-center">
                            <h3 className="text-[1.35rem] font-display font-semibold tracking-tight mb-2 leading-none text-white drop-shadow-md">{ach.name}</h3>
                            <p className="text-xs font-medium text-ink-2 leading-relaxed max-w-[220px] mx-auto ">{ach.desc}</p>
                        </div>

                        <div className="w-full mt-auto space-y-4 bg-black/40 p-4 rounded-xl border border-line backdrop-blur-md">
                            <div className="flex justify-between items-end">
                                <div className="text-left">
                                    <span className="block font-mono text-[9px] text-ink-2 mb-1.5">
                                        {ach.stackable ? `Rango` : 'Estado'}
                                    </span>
                                    <div className="flex items-center gap-2">
                                        <div className={`flex items-center justify-center w-6 h-6 rounded bg-black/50 border ${rank.border} shadow-lg`}>
                                            <span className={`text-[10px] font-bold ${rank.color}`}>{tierLevel}</span>
                                        </div>
                                        <span className={`text-sm font-display font-bold ${rank.color}`}>
                                            {rank.name}
                                        </span>
                                    </div>
                                </div>
                                <div className="text-right">
                                    <span className="block font-mono text-[9px] text-ink-2 mb-1.5">Progreso</span>
                                    <span className={`text-sm font-mono font-bold ${isUnlocked ? 'text-white/90' : 'text-ink-2'}`}>
                                        {current}<span className="text-[10px] text-ink-2 ml-0.5">{ach.unit || ''}</span> <span className="mx-0.5 text-ink-3">/</span> {target}<span className="text-[10px] text-ink-2 ml-0.5">{ach.unit || ''}</span>
                                    </span>
                                </div>
                            </div>

                            <div className="h-1.5 w-full bg-black/60 rounded-full overflow-hidden border border-line relative">
                                <div className={`bar-grow absolute top-0 bottom-0 left-0 ${isUnlocked ? (tierLevel >= 3 ? 'bg-gradient-to-r from-accent to-blue-500' : 'bg-gradient-to-r from-accent/50 to-accent') : 'bg-surface-3'}`} style={{ width: `${progressPct}%` }} />
                            </div>
                        </div>
                    </div>
                </div>
                </Card>
            </motion.div>
          );
        })}
      </div>
    </motion.div>
  );
};

export default AchievementsView;
