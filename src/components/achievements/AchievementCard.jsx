import React from 'react';
import { motion } from 'framer-motion';
import { Lock } from 'lucide-react';
import { Card } from '../ui/Card';

const AchievementCard = ({ ach, current, target, tierLevel, progressPct, rank, getTierColor }) => {
  const isUnlocked = tierLevel > 0;

  return (
    <motion.div
      whileHover={{ y: -8 }}
      transition={{ type: "spring", stiffness: 400, damping: 15 }}
      className="relative h-full group"
    >
      {/* Neon Glow Behind Card */}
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
};

export default AchievementCard;
