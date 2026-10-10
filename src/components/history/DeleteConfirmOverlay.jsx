import React from 'react';
import { Trash2 } from 'lucide-react';

const DeleteConfirmOverlay = ({ isVisible, onConfirm, onCancel, title = '¿Eliminar sesión?' }) => {
  if (!isVisible) return null;

  return (
    <div
      className="fixed inset-0 z-[300] bg-black/70 flex items-end md:items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      onClick={onCancel}
    >
      <div
        className="w-full max-w-sm bg-surface border border-line rounded-2xl p-5 text-center mb-[var(--safe-bottom)]"
        onClick={(e) => e.stopPropagation()}
      >
        <p className="text-lg font-semibold text-white">{title}</p>
        <p className="text-sm text-ink-2 mt-1">Esta acción no se puede deshacer.</p>
        <div className="grid grid-cols-2 gap-2 mt-5">
          <button
            type="button"
            onClick={onCancel}
            className="h-12 rounded-xl bg-surface-2 hover:bg-surface-3 text-sm font-medium cursor-pointer transition-colors"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="h-12 rounded-xl bg-red-500/15 text-red-400 text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer"
          >
            <Trash2 size={16} /> Eliminar
          </button>
        </div>
      </div>
    </div>
  );
};

export default DeleteConfirmOverlay;
