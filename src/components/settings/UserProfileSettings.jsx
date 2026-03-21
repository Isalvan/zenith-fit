import React from 'react';
import { User, Save, Bell, BellOff, Clock, Calendar } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { Card } from '../ui/Card';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';

const DAYS = [
    { id: 1, label: 'L' },
    { id: 2, label: 'M' },
    { id: 3, label: 'X' },
    { id: 4, label: 'J' },
    { id: 5, label: 'V' },
    { id: 6, label: 'S' },
    { id: 0, label: 'D' },
];

const UserProfileSettings = ({ 
  weeklyTarget, setWeeklyTarget, 
  notificationEnabled, setNotificationEnabled,
  notificationTime, setNotificationTime,
  notificationDays = [], setNotificationDays,
  onSave, isSaving 
}) => {
  
  const handleToggleNotifications = async () => {
    if (!notificationEnabled) {
      if ('Notification' in window) {
        const permission = await Notification.requestPermission();
        if (permission === 'granted') {
          setNotificationEnabled(true);
        } else {
          alert('Se requiere permiso para las notificaciones.');
        }
      } else {
        alert('Este navegador no soporta notificaciones.');
      }
    } else {
      setNotificationEnabled(false);
    }
  };

  const toggleDay = (dayId) => {
    if (notificationDays.includes(dayId)) {
        setNotificationDays(notificationDays.filter(id => id !== dayId));
    } else {
        setNotificationDays([...notificationDays, dayId]);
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
                        <p className="text-[0.6rem] font-bold text-white/20 uppercase">Avisos de sesión en tu móvil</p>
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
                        className="space-y-6 pt-4 border-t border-white/5"
                    >
                        <div className="space-y-4">
                          <div className="flex items-center gap-2 text-[0.6rem] font-black text-white/20 uppercase tracking-[0.2em]">
                              <Calendar size={12} />
                              <span>Días de Entrenamiento</span>
                          </div>
                          <div className="flex justify-between gap-1">
                            {DAYS.map(day => (
                                <button
                                    key={day.id}
                                    onClick={() => toggleDay(day.id)}
                                    className={`flex-1 aspect-square rounded-xl text-[0.65rem] font-black transition-all border ${
                                        notificationDays.includes(day.id)
                                            ? 'bg-accent border-accent text-black shadow-[0_0_15px_rgba(var(--accent-rgb),0.3)]'
                                            : 'bg-white/5 border-white/10 text-white/40 hover:bg-white/10'
                                    }`}
                                >
                                    {day.label}
                                </button>
                            ))}
                          </div>
                        </div>

                        <div className="space-y-4">
                          <div className="flex items-center gap-2 text-[0.6rem] font-black text-white/20 uppercase tracking-[0.2em]">
                              <Clock size={12} />
                              <span>Hora del Recordatorio</span>
                          </div>
                          <Input 
                              type="time"
                              value={notificationTime}
                              onChange={(e) => setNotificationTime(e.target.value)}
                              className="bg-white/[0.03] border-white/10 font-bold"
                          />
                        </div>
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
