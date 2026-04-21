import React from 'react';
import { Trophy, Calendar, Zap, Activity } from 'lucide-react';
import { Card } from './Card';

export const ShareCard = ({ workout, prsHit = [] }) => {
  const totalVolume = workout.exercises?.reduce((acc, ex) => 
    acc + (ex.sets?.reduce((sAcc, s) => sAcc + (Number(s.weight) * Number(s.reps) || 0), 0) || 0), 0) || 0;

  return (
    <div id="zenith-share-card" className="w-[400px] bg-black p-8 relative overflow-hidden font-sans border-4 border-accent/20">
      {/* Background Decor */}
      <div className="absolute top-0 right-0 w-64 h-64 bg-accent/10 blur-[100px] -mr-32 -mt-32 rounded-full" />
      <div className="absolute bottom-0 left-0 w-64 h-64 bg-accent/5 blur-[80px] -ml-32 -mb-32 rounded-full" />

      <div className="relative z-10">
        <div className="flex justify-between items-start mb-10">
          <div>
            <h1 className="text-4xl font-display font-black text-white italic leading-none mb-2 uppercase tracking-tighter">ZENITH FIT</h1>
            <div className="flex items-center gap-2 text-accent/60 text-[0.6rem] font-black tracking-[0.3em] uppercase">
                <Calendar size={10} />
                <span>{new Date().toLocaleDateString('es-ES', { day: 'numeric', month: 'long' }).toUpperCase()}</span>
            </div>
          </div>
          <div className="p-3 bg-accent/10 rounded-2xl border border-accent/20 shadow-[0_0_20px_rgba(var(--accent-rgb),0.2)]">
            <Activity size={24} className="text-accent" />
          </div>
        </div>

        <div className="mb-10">
          <h2 className="text-5xl font-display font-black text-white uppercase leading-none tracking-tighter mb-4">
            {workout.name || 'SESIÓN COMPLETADA'}
          </h2>
          <div className="h-1 w-20 bg-accent rounded-full" />
        </div>

        <div className="grid grid-cols-2 gap-6 mb-10">
          <div className="bg-white/[0.03] border border-white/5 p-4 rounded-2xl">
            <p className="text-[0.5rem] font-black text-white/30 uppercase tracking-[0.2em] mb-1">Volumen Total</p>
            <div className="flex items-baseline gap-1">
                <span className="text-3xl font-display font-black text-accent italic">{(totalVolume / 1000).toFixed(1)}</span>
                <span className="text-xs font-black text-accent/40 uppercase">ton</span>
            </div>
          </div>
          <div className="bg-white/[0.03] border border-white/5 p-4 rounded-2xl">
            <p className="text-[0.5rem] font-black text-white/30 uppercase tracking-[0.2em] mb-1">Ejercicios</p>
            <div className="flex items-baseline gap-1">
                <span className="text-3xl font-display font-black text-white italic">{workout.exercises?.length || 0}</span>
                <span className="text-xs font-black text-white/20 uppercase">mov</span>
            </div>
          </div>
        </div>

        {prsHit.length > 0 && (
          <div className="mb-8">
            <div className="flex items-center gap-2 mb-4">
              <Trophy size={14} className="text-accent" />
              <p className="text-[0.6rem] font-black text-white tracking-[0.3em] uppercase">Nuevos Récords</p>
            </div>
            <div className="space-y-2">
              {prsHit.slice(0, 3).map((pr, i) => (
                <div key={i} className="flex items-center justify-between p-3 bg-accent/5 border border-accent/10 rounded-xl">
                  <span className="text-[0.7rem] font-black text-white uppercase truncate pr-4">{pr.name}</span>
                  <span className="text-xs font-black text-accent italic whitespace-nowrap">{pr.weight}kg</span>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="flex items-center justify-between pt-6 border-t border-white/5">
            <div className="flex items-center gap-2">
                <Zap size={12} className="text-accent" />
                <span className="text-[0.5rem] font-black text-white/20 uppercase tracking-widest leading-none">High Performance Tracker</span>
            </div>
            <span className="text-[0.5rem] font-bold text-accent italic">@zenithfit</span>
        </div>
      </div>
    </div>
  );
};
