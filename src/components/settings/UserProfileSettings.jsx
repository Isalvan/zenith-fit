import React from 'react';
import { User, Save, Bell, BellOff, Clock } from 'lucide-react';
import { motion } from 'framer-motion';
import { Card } from '../ui/Card';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';

const UserProfileSettings = ({ 
  weeklyTarget, setWeeklyTarget, 
  notificationEnabled, setNotificationEnabled,
  notificationTime, setNotificationTime,
  onSave, isSaving 
}) => {
  
  const handleToggleNotifications = async () => {
    if (!notificationEnabled) {
      const permission = await Notification.requestPermission();
      if (permission === 'granted') {
        setNotificationEnabled(true);
      } else {
        alert('Se requiere permiso para las notificaciones.');
      }
    } else {
      setNotificationEnabled(false);
    }
  };

  return (
    <motion.div 
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -10 }}
      className="max-w-xl text-left space-y-6"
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
            <p className="text-xs text-white/40 mb-2">Define tu meta de adherencia por semana (ej: 4).</p>
            <Input 
              type="number" 
              inputMode="numeric"
              value={weeklyTarget} 
              onChange={(e) => setWeeklyTarget(e.target.value)}
              className="text-xl md:text-2xl font-black h-16 bg-white/[0.02] border-white/10 focus:border-accent"
            />
          </div>
        </div>
      </Card>

      <Card className="p-6 md:p-10 rounded-3xl md:rounded-[2.5rem] border-white/5 bg-white/[0.01]">
        <div className="flex items-center gap-4 mb-8">
          <div className="p-2 bg-accent/10 rounded-xl">
            <Bell size={18} className="text-accent" />
          </div>
          <h2 className="text-sm md:text-lg font-black tracking-[0.2em] uppercase text-white/60">Recordatorios</h2>
        </div>

        <div className="space-y-8">
            <div className="flex items-center justify-between p-4 rounded-2xl bg-white/[0.03] border border-white/5">
                <div className="flex items-center gap-4">
                    <div className={`p-3 rounded-xl transition-colors ${notificationEnabled ? 'bg-accent/20 text-accent' : 'bg-white/5 text-white/20'}`}>
                        {notificationEnabled ? <Bell size={20} /> : <BellOff size={20} />}
                    </div>
                    <div>
                        <p className="text-[0.65rem] font-black uppercase tracking-widest text-white/80">Notificaciones</p>
                        <p className="text-[0.6rem] font-bold text-white/20 uppercase">Recordatorio diario de sesión</p>
                    </div>
                </div>
                <button 
                  onClick={handleToggleNotifications}
                  className={`w-12 h-6 rounded-full transition-all relative ${notificationEnabled ? 'bg-accent' : 'bg-white/10'}`}
                >
                    <motion.div 
                      animate={{ x: notificationEnabled ? 24 : 4 }}
                      className="absolute top-1 w-4 h-4 bg-white rounded-full shadow-lg"
                    />
                </button>
            </div>

            <AnimatePresence>
                {notificationEnabled && (
                    <motion.div 
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: 'auto' }}
                        exit={{ opacity: 0, height: 0 }}
                        className="space-y-4 pt-4 border-t border-white/5"
                    >
                        <div className="flex items-center gap-2 mb-2 text-[0.6rem] font-black text-white/20 uppercase tracking-[0.2em]">
                            <Clock size={12} />
                            <span>Hora del Recordatorio</span>
                        </div>
                        <Input 
                            type="time"
                            value={notificationTime}
                            onChange={(e) => setNotificationTime(e.target.value)}
                            className="bg-white/[0.03] border-white/10 font-bold"
                        />
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
      </Card>

      <Button 
        onClick={onSave}
        disabled={isSaving}
        className="w-full py-5 md:py-6 font-black uppercase tracking-widest bg-accent text-black shadow-[0_10px_30px_rgba(var(--accent-rgb),0.2)]"
        icon={Save}
      >
        {isSaving ? 'Guardando...' : 'Aplicar Ajustes'}
      </Button>
    </motion.div>
  );
};

export default UserProfileSettings;
