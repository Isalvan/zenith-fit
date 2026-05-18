import React from 'react';
import { Card } from '../ui/Card';
import { Sparkles, LogIn, LogOut, FileText } from 'lucide-react';
import { Input } from '../ui/Input';

const SessionSummary = ({ startTime, setStartTime, endTime, setEndTime, notes, setNotes }) => {
  return (
    <Card className="p-5 md:p-8 mb-8 border-accent/10 bg-accent/[0.02] rounded-3xl md:rounded-[2.5rem]">
      <div className="flex items-center gap-3 mb-6">
        <div className="p-2 bg-accent/10 rounded-xl">
          <Sparkles size={16} className="text-accent" />
        </div>
        <h3 className="text-[0.65rem] font-black uppercase tracking-[0.2em] text-white/60">Contexto de Sesión</h3>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 md:gap-6">
        <div className="space-y-2">
          <label className="text-[0.55rem] font-black text-white/30 uppercase tracking-widest flex items-center gap-2">
            <LogIn size={12} /> Hora entrada
          </label>
          <Input
            type="time"
            value={startTime}
            onChange={(e) => setStartTime(e.target.value)}
            className="bg-white/[0.02] border-white/5 focus:border-accent"
          />
        </div>
        <div className="space-y-2">
          <label className="text-[0.55rem] font-black text-white/30 uppercase tracking-widest flex items-center gap-2">
            <LogOut size={12} /> Hora salida
          </label>
          <Input
            type="time"
            value={endTime}
            onChange={(e) => setEndTime(e.target.value)}
            className="bg-white/[0.02] border-white/5 focus:border-accent"
          />
        </div>
        <div className="space-y-2 md:col-span-2">
          <label className="text-[0.55rem] font-black text-white/30 uppercase tracking-widest flex items-center gap-2">
            <FileText size={12} /> Notas del atleta
          </label>
          <Input
            type="text"
            placeholder="Sensaciones, molestias, PRs..."
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className="bg-white/[0.02] border-white/5 focus:border-accent"
          />
        </div>
      </div>
    </Card>
  );
};

export default SessionSummary;
