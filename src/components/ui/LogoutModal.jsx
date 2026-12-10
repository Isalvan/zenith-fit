import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Power, Trash2, X, ShieldAlert, Monitor } from 'lucide-react';
import { Card } from './Card';
import { sheetMotion } from './motionPresets';
import { isApiMode } from '../../data/source';
import { authSession } from '../../data/session';
import { pendingCount } from '../../data/offline/outbox';
import { getPendingWorkoutIds } from '../../utils/workoutPersistence';

// Lo guardado en el dispositivo que aún no ha subido se pierde al cerrar sesión.
function countUnsynced() {
  try {
    const uid = authSession.currentUser?.uid;
    if (!uid) return 0;
    return getPendingWorkoutIds(uid).length + (isApiMode() ? pendingCount(uid) : 0);
  } catch {
    return 0;
  }
}

export const LogoutModal = ({ isOpen, onClose, onConfirmLogout, isLoggingOut, error }) => {
  if (!isOpen) return null;

  const unsynced = countUnsynced();
  const isSharedDevice = typeof sessionStorage !== 'undefined' && sessionStorage.getItem('zenith_shared_device') === 'true';

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-[250] flex items-center justify-center p-4 bg-black/80 backdrop-blur-md">
        <motion.div
          {...sheetMotion}
          className="w-full max-w-md relative"
        >
          <Card className="p-4 md:p-6 border-line bg-zinc-950/90 rounded-2xl shadow-2xl overflow-hidden relative">
            <button
              onClick={onClose}
              disabled={isLoggingOut}
              className="absolute top-6 right-6 p-2 rounded-xl text-ink-2 hover:text-white hover:bg-surface-2 transition-colors"
            >
              <X size={18} />
            </button>

            <div className="flex items-center gap-3 mb-4">
              <div className="p-3 bg-red-500/10 rounded-2xl text-red-400 border border-red-500/20">
                <Power size={22} />
              </div>
              <div>
                <h3 className="text-xl font-display font-semibold tracking-tight text-white ">
                  Cerrar Sesión
                </h3>
                <p className="text-xs font-bold text-ink-2">
                  Selecciona la política de salida
                </p>
              </div>
            </div>

            {isSharedDevice && (
              <div className="mb-4 p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/20 flex items-center gap-3">
                <Monitor size={16} className="text-amber-400 shrink-0" />
                <p className="text-xs text-amber-300/90 font-bold ">
                  Modo Dispositivo Compartido activo. Se recomienda borrar los datos locales.
                </p>
              </div>
            )}

            {unsynced > 0 && (
              <div role="alert" className="mb-4 p-3.5 rounded-2xl bg-red-500/10 border border-red-500/20 flex items-center gap-3">
                <ShieldAlert size={16} className="text-red-400 shrink-0" />
                <p className="text-xs text-red-300/90 font-bold">
                  {unsynced === 1 ? 'Hay 1 cambio sin subir' : `Hay ${unsynced} cambios sin subir`}. Conéctate y espera a que se sincronice antes de cerrar sesión, o se perderá.
                </p>
              </div>
            )}

            {error && <p role="alert" className="text-sm text-red-400">{error.message}</p>}

            <div className="space-y-3 my-6">
              {/* Opción 1: Logout Estándar */}
              <button
                type="button"
                disabled={isLoggingOut}
                onClick={() => onConfirmLogout(false)}
                className="w-full p-4 rounded-2xl bg-surface hover:bg-surface-2 border border-line hover:border-white/20 text-left transition-all group flex items-start gap-4 cursor-pointer"
              >
                <div className="p-2.5 rounded-xl bg-surface-2 group-hover:bg-accent/10 text-white/60 group-hover:text-accent transition-colors shrink-0">
                  <Power size={18} />
                </div>
                <div>
                  <span className="text-xs font-semibold text-white group-hover:text-accent transition-colors block">
                    {error?.forceWipe === false ? 'Reintentar cierre de sesión' : 'Cerrar Sesión'}
                  </span>
                  <span className="text-xs font-medium text-ink-2 block mt-0.5 leading-relaxed">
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
                  <span className="text-xs font-semibold text-red-400 block flex items-center gap-2">
                    {error?.forceWipe === true ? 'Reintentar cierre y borrado' : 'Cerrar Sesión y Borrar Datos Locales'}
                  </span>
                  <span className="text-xs font-medium text-ink-2 block mt-0.5 leading-relaxed">
                    Elimina completamente IndexedDB, borradores y datos cacheados de Zenith Fit. Recomendado en ordenadores públicos.
                  </span>
                </div>
              </button>
            </div>

            <button
              type="button"
              disabled={isLoggingOut}
              onClick={onClose}
              className="w-full py-3.5 text-xs font-semibold text-ink-2 hover:text-white transition-colors"
            >
              Cancelar
            </button>
          </Card>
        </motion.div>
      </div>
    </AnimatePresence>
  );
};
