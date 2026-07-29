import React from 'react';
import { motion } from 'framer-motion';
import { Trophy, Lock, CheckCircle2, TrendingUp, Zap, Flame } from 'lucide-react';
import { Card } from './ui/Card';
import { Badge } from './ui/Badge';

// Assets
import strengthBadge from '../assets/badges/strength.png';
import volumeBadge from '../assets/badges/volume.png';
import streakBadge from '../assets/badges/streak.png';
import prBadge from '../assets/badges/pr.png';

import titanBadge from '../assets/badges/titan.png';
import enduranceBadge from '../assets/badges/endurance.png';
import chronosBadge from '../assets/badges/chronos.png';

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
import { RefreshCw } from 'lucide-react';

const AchievementsView = () => {
  const [userStats, setUserStats] = React.useState({});
  const [loading, setLoading] = React.useState(true);
  const [isSyncing, setIsSyncing] = React.useState(false);

  React.useEffect(() => {
    if (!auth.currentUser) return;

    // AUTO-SYNC ON ENTRY
    const performSync = async () => {
      setIsSyncing(true);
      try {
        await syncRetroactiveAchievements(auth.currentUser.uid);
      } catch (err) {
        console.error("Auto-sync error:", err);
      } finally {
        setIsSyncing(false);
      }
    };
    performSync();
    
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
    if (level >= 4) return { name: 'LEYENDA', color: 'text-yellow-500', bg: 'bg-yellow-500/10', border: 'border-yellow-500/30' };
    if (level >= 3) return { name: 'ÉLITE', color: 'text-blue-500', bg: 'bg-blue-500/10', border: 'border-blue-500/30' };
    if (level >= 2) return { name: 'VETERANO', color: 'text-accent', bg: 'bg-accent/10', border: 'border-accent/30' };
    if (level >= 1) return { name: 'INICIADO', color: 'text-white', bg: 'bg-white/10', border: 'border-white/20' };
    return { name: 'BLOQUEADO', color: 'text-white/20', bg: 'bg-white/5', border: 'border-white/5' };
  };

  const getTierColor = (ach, current) => {
    if (!ach.stackable) return 'border-accent/20 bg-accent/[0.03] shadow-[0_0_20px_rgba(var(--accent-rgb),0.1)]';
    const level = ach.tiers.filter(t => current >= t).length;
    if (level >= 4) return 'border-yellow-500/40 bg-yellow-500/[0.03] shadow-[0_0_40px_rgba(234,179,8,0.2)]';
    if (level >= 3) return 'border-blue-500/40 bg-blue-500/[0.03] shadow-[0_0_40px_rgba(59,130,246,0.2)]';
    if (level >= 2) return 'border-accent/40 bg-accent/[0.03] shadow-[0_0_40px_rgba(var(--accent-rgb),0.2)]';
    return 'border-accent/20 bg-accent/[0.03] shadow-[0_0_20px_rgba(var(--accent-rgb),0.1)]';
  };

  if (loading) return (
    <div className="flex flex-col items-center justify-center py-40">
        <div className="relative mb-8">
            <div className="absolute inset-0 bg-accent/30 blur-2xl rounded-full animate-pulse" />
            <motion.div 
                animate={{ rotate: 360 }}
                transition={{ duration: 1.5, repeat: Infinity, ease: "linear" }}
                className="relative w-16 h-16 border-[3px] border-white/5 border-t-accent border-r-accent/50 rounded-full"
            />
        </div>
        <span className="text-[0.6rem] font-black uppercase tracking-[0.4em] text-white/40 italic">Sincronizando Archivo Zenith...</span>
    </div>
  );

  return (
    <motion.div 
      initial={{ opacity: 0, scale: 0.98 }}
      animate={{ opacity: 1, scale: 1 }}
      className="pb-32 md:pb-24 px-4 max-w-7xl mx-auto"
    >
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-8 mb-16">
        <div className="flex items-center gap-6">
            <div className="relative w-20 h-20 bg-accent/10 rounded-[1.5rem] flex items-center justify-center text-accent border border-accent/30 shadow-[0_0_60px_rgba(0,238,255,0.25)] backdrop-blur-xl">
                <div className="absolute inset-0 bg-accent/20 blur-xl rounded-full opacity-50 animate-pulse" />
                <Trophy size={36} strokeWidth={1.5} className="relative z-10 drop-shadow-[0_0_15px_rgba(0,238,255,0.8)]" />
            </div>
            <div>
                <h2 className="text-5xl md:text-8xl font-display font-black uppercase tracking-tighter leading-none italic bg-clip-text text-transparent bg-gradient-to-br from-white via-white to-white/30 drop-shadow-[0_0_30px_rgba(255,255,255,0.1)]">SALA DE TROFEOS</h2>
                <div className="flex items-center gap-3 mt-4">
                    <div className="w-2 h-2 bg-accent rounded-full animate-pulse" />
                    <p className="text-white/30 text-[0.7rem] font-black uppercase tracking-[0.4em] italic">Servicio de Logros Activo • En Tiempo Real</p>
                </div>
            </div>
        </div>
        <div className="flex gap-4">
            <div className={`px-6 py-4 bg-white/5 border border-white/10 rounded-3xl backdrop-blur-md flex items-center gap-3 transition-all ${isSyncing ? 'opacity-100' : 'opacity-40'}`}>
                <RefreshCw size={14} className={isSyncing ? "animate-spin text-accent" : "text-white/20"} />
                <span className="text-[0.6rem] font-black uppercase tracking-[0.2em]">{isSyncing ? 'Actualizando...' : 'Archivo Sincronizado'}</span>
            </div>
            <div className="px-8 py-4 bg-white/[0.03] border border-white/5 rounded-3xl backdrop-blur-md">
                <span className="block text-[0.55rem] font-black text-white/20 uppercase tracking-[0.2em] mb-1">Logros Completados</span>
                <span className="text-3xl font-display font-black text-accent italic">{(userStats.unlocked_ids?.length || 0)} <span className="text-xs font-sans text-white/20 not-italic">/ 12</span></span>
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
                whileHover={{ y: -8 }}
                transition={{ type: "spring", stiffness: 400, damping: 15 }}
                className="relative h-full group"
            >
                {/* Neon Glow Behind Card for Pro-Max Effect */}
                {isUnlocked && (
                  <div className={`absolute -inset-0.5 rounded-2xl blur-xl opacity-0 group-hover:opacity-40 transition-opacity duration-500 ${tierLevel >= 3 ? 'bg-blue-500' : 'bg-accent'}`} />
                )}

                <Card 
                className={`p-0 h-full flex flex-col relative overflow-hidden transition-all duration-700 bg-[#050505]/80 border-[0.5px] ${isUnlocked ? getTierColor(ach, current) : 'border-white/10 opacity-75'}`}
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
                                    <div className="w-14 h-14 rounded-full bg-black/80 border border-white/10 flex items-center justify-center shadow-2xl backdrop-blur-md">
                                        <Lock size={20} className="text-white/40" />
                                    </div>
                                </div>
                            )}
                        </div>
                    </div>

                    <div className="flex-1 w-full flex flex-col justify-between z-10">
                        <div className="mb-6 text-center">
                            <h3 className="text-[1.35rem] font-display font-black uppercase tracking-tight mb-2 italic leading-none text-white drop-shadow-md">{ach.name}</h3>
                            <p className="text-[0.65rem] font-medium text-white/40 leading-relaxed max-w-[220px] mx-auto tracking-wide">{ach.desc}</p>
                        </div>

                        <div className="w-full mt-auto space-y-4 bg-black/40 p-4 rounded-xl border border-white/[0.03] backdrop-blur-md">
                            <div className="flex justify-between items-end">
                                <div className="text-left">
                                    <span className="block font-mono text-[9px] text-white/30 uppercase tracking-widest mb-1.5">
                                        {ach.stackable ? `Rango` : 'Estado'}
                                    </span>
                                    <div className="flex items-center gap-2">
                                        <div className={`flex items-center justify-center w-6 h-6 rounded bg-black/50 border ${rank.border} shadow-lg`}>
                                            <span className={`text-[10px] font-bold ${rank.color}`}>{tierLevel}</span>
                                        </div>
                                        <span className={`text-sm font-display font-bold italic tracking-wider ${rank.color}`}>
                                            {rank.name}
                                        </span>
                                    </div>
                                </div>
                                <div className="text-right">
                                    <span className="block font-mono text-[9px] text-white/30 uppercase tracking-widest mb-1.5">Progreso</span>
                                    <span className={`text-sm font-mono font-bold ${isUnlocked ? 'text-white/90' : 'text-white/40'}`}>
                                        {current}<span className="text-[10px] text-white/30 ml-0.5">{ach.unit || ''}</span> <span className="mx-0.5 text-white/20">/</span> {target}<span className="text-[10px] text-white/30 ml-0.5">{ach.unit || ''}</span>
                                    </span>
                                </div>
                            </div>

                            <div className="h-1.5 w-full bg-black/60 rounded-full overflow-hidden border border-white/5 relative">
                                <motion.div 
                                    initial={{ width: 0 }}
                                    animate={{ width: `${progressPct}%` }}
                                    transition={{ duration: 1.5, ease: "circOut" }}
                                    className={`absolute top-0 bottom-0 left-0 ${isUnlocked ? (tierLevel >= 3 ? 'bg-gradient-to-r from-accent to-blue-500' : 'bg-gradient-to-r from-accent/50 to-accent') : 'bg-white/10'}`}
                                >
                                    {isUnlocked && (
                                        <motion.div 
                                            animate={{ x: ["-100%", "200%"] }}
                                            transition={{ duration: 2, repeat: Infinity, ease: "linear" }}
                                            className="absolute inset-0 bg-gradient-to-r from-transparent via-white/30 to-transparent w-1/2" 
                                        />
                                    )}
                                </motion.div>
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
