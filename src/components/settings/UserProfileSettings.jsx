import React from 'react';
import { User, Save } from 'lucide-react';
import { motion } from 'framer-motion';
import { Card } from '../ui/Card';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';

const UserProfileSettings = ({ weeklyTarget, setWeeklyTarget, onSave, isSaving }) => {
  return (
    <motion.div 
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -10 }}
      className="max-w-xl text-left"
    >
      <Card className="p-6 md:p-10 rounded-3xl md:rounded-[2.5rem] border-white/5 bg-white/[0.01]">
        <div className="flex items-center gap-4 mb-8">
          <div className="p-2 bg-accent/10 rounded-xl">
            <User size={18} className="text-accent" />
          </div>
          <h2 className="text-sm md:text-lg font-black tracking-[0.2em] uppercase text-white/60">Perfil de Entrenamiento</h2>
        </div>
        
        <div className="space-y-8">
          <div className="space-y-4">
            <label className="text-[0.65rem] font-black text-white/30 uppercase tracking-[0.2em] block">
              Objetivo Semanal de Sesiones
            </label>
            <p className="text-xs text-white/40 mb-2">Define tu meta de adherencia por semana (ej: 4). El dashboard usará este valor para calcular tu progreso en el microciclo actual.</p>
            <Input 
              type="number" 
              inputMode="numeric"
              value={weeklyTarget} 
              onChange={(e) => setWeeklyTarget(e.target.value)}
              className="text-xl md:text-2xl font-black h-16 bg-white/[0.02] border-white/10 focus:border-accent"
            />
          </div>

          <Button 
            onClick={onSave}
            disabled={isSaving}
            className="w-full py-5 md:py-6 font-black uppercase tracking-widest bg-accent text-black shadow-[0_10px_30px_rgba(var(--accent-rgb),0.2)]"
            icon={Save}
          >
            {isSaving ? 'Guardando...' : 'Aplicar Ajustes'}
          </Button>
        </div>
      </Card>
    </motion.div>
  );
};

export default UserProfileSettings;
