import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Power, Trash2, X, ShieldAlert, Monitor } from 'lucide-react';
import { Card } from './Card';

export const LogoutModal = ({ isOpen, onClose, onConfirmLogout, isLoggingOut }) => {
  if (!isOpen) return null;

  const isSharedDevice = typeof sessionStorage !== 'undefined' && sessionStorage.getItem('zenith_shared_device') === 'true';

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-[250] flex items-center justify-center p-4 bg-black/80 backdrop-blur-md">
        <motion.div
          initial={{ opacity: 0, scale: 0.95 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 0.95 }}
          className="w-full max-w-md relative"
        >
          <Card className="p-6 md:p-8 border-white/10 bg-zinc-950/90 rounded-[2.5rem] shadow-2xl overflow-hidden relative">
            <button
              onClick={onClose}
              disabled={isLoggingOut}
              className="absolute top-6 right-6 p-2 rounded-xl text-white/40 hover:text-white hover:bg-white/5 transition-colors"
            >
              <X size={18} />
            </button>

            <div className="flex items-center gap-3 mb-4">
              <div className="p-3 bg-red-500/10 rounded-2xl text-red-400 border border-red-500/20">
                <Power size={22} />
              </div>
              <div>
                <h3 className="text-xl font-display font-black tracking-tight text-white uppercase italic">
                  Cerrar Sesión
                </h3>
                <p className="text-[0.65rem] font-bold uppercase tracking-widest text-white/40">
                  Selecciona la política de salida
                </p>
              </div>
            </div>

            {isSharedDevice && (
              <div className="mb-4 p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/20 flex items-center gap-3">
                <Monitor size={16} className="text-amber-400 shrink-0" />
                <p className="text-[0.65rem] text-amber-300/90 font-bold uppercase tracking-wider">
                  Modo Dispositivo Compartido activo. Se recomienda borrar los datos locales.
                </p>
              </div>
            )}

            <div className="space-y-3 my-6">
              {/* Opción 1: Logout Estándar */}
              <button
                type="button"
                disabled={isLoggingOut}
                onClick={() => onConfirmLogout(false)}
                className="w-full p-4 rounded-2xl bg-white/[0.02] hover:bg-white/5 border border-white/10 hover:border-white/20 text-left transition-all group flex items-start gap-4 cursor-pointer"
              >
                <div className="p-2.5 rounded-xl bg-white/5 group-hover:bg-accent/10 text-white/60 group-hover:text-accent transition-colors shrink-0">
                  <Power size={18} />
                </div>
                <div>
                  <span className="text-xs font-black uppercase tracking-wider text-white group-hover:text-accent transition-colors block">
                    Cerrar Sesión
                  </span>
                  <span className="text-[0.6rem] font-medium text-white/40 block mt-0.5 leading-relaxed">
                    Finaliza la sesión actual manteniendo la caché local para acelerar el próximo inicio.
                  </span>
                </div>
              </button>

              {/* Opción 2: Logout y Wipe */}
              <button
                type="button"
                disabled={isLoggingOut}
                onClick={() => onConfirmLogout(true)}
                className="w-full p-4 rounded-2xl bg-red-500/10 hover:bg-red-500/20 border border-red-500/30 text-left transition-all group flex items-start gap-4 cursor-pointer"
              >
                <div className="p-2.5 rounded-xl bg-red-500/20 text-red-400 shrink-0">
                  <Trash2 size={18} />
                </div>
                <div>
                  <span className="text-xs font-black uppercase tracking-wider text-red-400 block flex items-center gap-2">
                    Cerrar Sesión y Borrar Datos Locales
                  </span>
                  <span className="text-[0.6rem] font-medium text-white/50 block mt-0.5 leading-relaxed">
                    Elimina completamente IndexedDB, borradores y datos cacheados de Zenith Fit. Recomendado en ordenadores públicos.
                  </span>
                </div>
              </button>
            </div>

            <button
              type="button"
              disabled={isLoggingOut}
              onClick={onClose}
              className="w-full py-3.5 text-xs font-black uppercase tracking-widest text-white/40 hover:text-white transition-colors"
            >
              Cancelar
            </button>
          </Card>
        </motion.div>
      </div>
    </AnimatePresence>
  );
};
