import React from 'react';
import { motion } from 'framer-motion';
import { Trophy, RefreshCw } from 'lucide-react';

const AchievementsHeader = ({ isSyncing, unlockedCount }) => {
  return (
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
          <span className="text-3xl font-display font-black text-accent italic">{unlockedCount} <span className="text-xs font-sans text-white/20 not-italic">/ 12</span></span>
        </div>
      </div>
    </div>
  );
};

export default AchievementsHeader;
