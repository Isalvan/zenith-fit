import React from 'react';
import { User, Save, Bell, BellOff, Clock, Calendar, Key, Copy, RefreshCw, Check } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { Card } from '../ui/Card';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';
import { useToast } from '../ui/Toast';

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
  mcpKey, setMcpKey,
  onSave, isSaving 
}) => {
  
  const toast = useToast();
  const [copiedKey, setCopiedKey] = React.useState(false);

  const handleToggleNotifications = async () => {
    if (!notificationEnabled) {
      if ('Notification' in window) {
        const permission = await Notification.requestPermission();
        if (permission === 'granted') {
          setNotificationEnabled(true);
        } else {
          toast('Se requiere permiso para las notificaciones.', 'warning');
        }
      } else {
        toast('Este navegador no soporta notificaciones.', 'warning');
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

  const generateNewKey = () => {
    const newKey = 'zf_sk_' + window.crypto.randomUUID().replace(/-/g, '');
    setMcpKey(newKey);
  };

  const copyKey = () => {
    if (!mcpKey) return;
    navigator.clipboard.writeText(mcpKey);
    setCopiedKey(true);
    setTimeout(() => setCopiedKey(false), 2000);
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
            <Key size={18} className="text-accent" />
          </div>
          <div className="flex flex-col">
            <h2 className="text-sm md:text-lg font-black tracking-[0.2em] uppercase text-white/60">Zenith AI Sync (MCP Cloud & ChatGPT)</h2>
            <p className="text-[0.6rem] text-accent uppercase tracking-widest font-black mt-1">Conecta con ChatGPT / Claude en Cloudflare Workers Free</p>
          </div>
        </div>

        <div className="space-y-4">
          <p className="text-xs text-white/50 mb-4 leading-relaxed">
            Genera un Bearer Token seguro con scopes y expiración para conectar ChatGPT directamente a tu servidor MCP en la nube, sin PC encendido ni costes de hosting.
          </p>

          <div className="p-4 rounded-2xl bg-white/[0.02] border border-white/5 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-[0.65rem] font-black uppercase tracking-widest text-white/70">Permisos (Scopes)</span>
              <div className="flex gap-2">
                <span className="px-2 py-1 rounded-md bg-accent/20 text-accent text-[0.6rem] font-bold">Lectura (Perfil/Historial/Rutinas)</span>
                <span className="px-2 py-1 rounded-md bg-white/10 text-white/80 text-[0.6rem] font-bold">Escritura (Crear/Editar Rutinas)</span>
              </div>
            </div>
            <p className="text-[0.65rem] text-white/40">
              💡 <strong>Instrucciones para ChatGPT:</strong> En ChatGPT ve a <em>Ajustes &gt; Funciones avanzadas / MCP</em> o crea una <em>Acción</em> hacia <code>https://zenith-mcp.&lt;tu-subdominio&gt;.workers.dev/mcp</code> con autenticación <code>Bearer</code> usando esta clave.
            </p>
          </div>
          
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <Input 
                type="text" 
                value={mcpKey || 'No hay clave generada...'} 
                readOnly
                className="font-mono text-xs md:text-sm h-14 bg-black/40 border-white/10 text-white/70 pr-12"
              />
              {mcpKey && (
                <button 
                  onClick={copyKey}
                  className="absolute right-3 top-1/2 -translate-y-1/2 p-2 text-white/40 hover:text-accent transition-colors"
                  title="Copiar Clave"
                >
                  {copiedKey ? <Check size={16} className="text-green-400" /> : <Copy size={16} />}
                </button>
              )}
            </div>
            <button 
              onClick={generateNewKey}
              className="h-14 aspect-square flex items-center justify-center bg-white/5 hover:bg-white/10 border border-white/10 rounded-xl transition-all text-white/60 hover:text-white"
              title="Generar Nuevo Token Seguro"
            >
              <RefreshCw size={18} />
            </button>
          </div>
          {mcpKey && (
            <p className="text-[0.65rem] text-accent/80 font-bold tracking-wider mt-1">
              🔒 Clave generada con scopes: lectura y escritura. Pulsa &quot;Aplicar Ajustes&quot; para registrarla.
            </p>
          )}
          {!mcpKey && (
            <p className="text-[0.65rem] text-orange-400/80 uppercase font-bold tracking-wider mt-2">
              ⚠️ Necesitas generar un token seguro y guardar los ajustes.
            </p>
          )}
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
