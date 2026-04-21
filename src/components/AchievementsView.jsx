import React from 'react';
import { motion } from 'framer-motion';
import { Trophy, Lock, CheckCircle2, TrendingUp, Zap, Flame, RefreshCw } from 'lucide-react';
import { Card } from './ui/Card';
import { Badge } from './ui/Badge';
import { onSnapshot, doc } from 'firebase/firestore';
import { db, auth } from '../firebase';
import { syncRetroactiveAchievements } from '../utils/achievementTracker';

// Assets
import strengthBadge from '../assets/badges/strength.png';
import volumeBadge from '../assets/badges/volume.png';
import streakBadge from '../assets/badges/streak.png';
import prBadge from '../assets/badges/pr.png';
import titanBadge from '../assets/badges/titan.png';
import enduranceBadge from '../assets/badges/endurance.png';
import chronosBadge from '../assets/badges/chronos.png';

// Components
import AchievementsHeader from './achievements/AchievementsHeader';
import AchievementCard from './achievements/AchievementCard';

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

const AchievementsView = () => {
  const [userStats, setUserStats] = React.useState({});
  const [loading, setLoading] = React.useState(true);
  const [isSyncing, setIsSyncing] = React.useState(false);

  React.useEffect(() => {
    if (!auth.currentUser) return;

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
      <AchievementsHeader 
        isSyncing={isSyncing} 
        unlockedCount={userStats.unlocked_ids?.length || 0} 
      />

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 md:gap-8">
        {ACHIEVEMENTS.map((ach) => {
          const { current, target } = getProgressData(ach);
          const tierLevel = ach.stackable ? ach.tiers.filter(t => current >= t).length : (current >= ach.target ? 1 : 0);
          const progressPct = Math.min((current / target) * 100, 100);
          const rank = getRankData(tierLevel);

          return (
            <AchievementCard 
              key={ach.id}
              ach={ach}
              current={current}
              target={target}
              tierLevel={tierLevel}
              progressPct={progressPct}
              rank={rank}
              getTierColor={getTierColor}
            />
          );
        })}
      </div>
    </motion.div>
  );
};

export default AchievementsView;
