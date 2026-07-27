import React from 'react';
import { motion } from 'framer-motion';
import { Trash2, AlertCircle, X } from 'lucide-react';

const DeleteConfirmOverlay = ({ isVisible, onConfirm, onCancel }) => {
  if (!isVisible) return null;

  return (
    <motion.div 
      initial={{ opacity: 0, scale: 0.9 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.9 }}
      className="absolute inset-0 z-20 flex items-center justify-center p-4 md:p-6"
    >
      <div className="flex flex-col items-center gap-6 text-center w-full max-w-sm bg-[#0A0A0B] p-8 md:p-10 rounded-[2rem] border border-red-500/20 shadow-[0_20px_60px_rgba(0,0,0,0.8)]">
        <div className="p-4 bg-red-500 shadow-[0_0_40px_rgba(239,68,68,0.4)] rounded-2xl text-black">
          <AlertCircle size={32} strokeWidth={3} />
        </div>
        <div className="space-y-2">
          <p className="text-xl md:text-2xl font-display font-black text-white uppercase tracking-tight leading-none">¿Eliminar sesión?</p>
          <p className="text-[0.65rem] md:text-xs font-bold text-white/40 uppercase tracking-widest">Esta acción es irreversible</p>
        </div>
        <div className="flex flex-col gap-3 w-full mt-2">
          <button 
            onClick={onConfirm}
            className="w-full py-4 md:py-5 bg-red-500 text-black rounded-2xl font-black text-[0.7rem] md:text-xs uppercase tracking-widest hover:bg-red-400 transition-colors cursor-pointer flex items-center justify-center gap-3 shadow-[0_10px_30px_rgba(239,68,68,0.3)] active:scale-95"
          >
            <Trash2 size={18} /> CONFIRMAR BORRADO
          </button>
          <button 
            onClick={onCancel}
            className="w-full py-4 md:py-5 bg-white/5 text-white/60 rounded-2xl font-black text-[0.7rem] md:text-xs uppercase tracking-widest hover:bg-white/10 hover:text-white transition-colors cursor-pointer flex items-center justify-center gap-3 active:scale-95"
          >
            <X size={18} /> CANCELAR
          </button>
        </div>
      </div>
    </motion.div>
  );
};

export default DeleteConfirmOverlay;
