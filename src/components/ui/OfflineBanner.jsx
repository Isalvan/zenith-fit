import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { WifiOff, CheckCircle2 } from 'lucide-react';

export function OfflineBanner() {
  const [isOffline, setIsOffline] = useState(!navigator.onLine);
  const [wasOffline, setWasOffline] = useState(false);
  const [showRestored, setShowRestored] = useState(false);

  useEffect(() => {
    const onOffline = () => {
      setIsOffline(true);
      setWasOffline(true);
    };

    const onOnline = () => {
      setIsOffline(false);
      if (wasOffline) {
        setShowRestored(true);
        const timer = setTimeout(() => {
          setShowRestored(false);
        }, 4000);
        return () => clearTimeout(timer);
      }
    };

    window.addEventListener('offline', onOffline);
    window.addEventListener('online', onOnline);
    return () => {
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('online', onOnline);
    };
  }, [wasOffline]);

  if (!isOffline && !showRestored) return null;

  return (
    <AnimatePresence>
      {isOffline ? (
        <motion.div
          key="offline"
          initial={{ y: -48 }}
          animate={{ y: 0 }}
          exit={{ y: -48 }}
          transition={{ type: 'spring', stiffness: 300, damping: 30 }}
          className="fixed top-0 left-0 right-0 z-[9998] flex items-center justify-center gap-2 bg-yellow-500/90 backdrop-blur-sm py-2 px-4 shadow-md"
        >
          <WifiOff size={14} className="text-black animate-pulse" />
          <span className="text-[0.65rem] font-black uppercase tracking-widest text-black">
            Sin conexión · Mostrando datos guardados en caché local
          </span>
        </motion.div>
      ) : showRestored ? (
        <motion.div
          key="restored"
          initial={{ y: -48 }}
          animate={{ y: 0 }}
          exit={{ y: -48 }}
          transition={{ type: 'spring', stiffness: 300, damping: 30 }}
          className="fixed top-0 left-0 right-0 z-[9998] flex items-center justify-center gap-2 bg-emerald-500/90 backdrop-blur-sm py-2 px-4 shadow-md"
        >
          <CheckCircle2 size={14} className="text-black" />
          <span className="text-[0.65rem] font-black uppercase tracking-widest text-black">
            Conexión restablecida · Datos sincronizados con la nube
          </span>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}

