import React, { createContext, useContext, useState, useCallback, useEffect, useRef, useId } from 'react';

export function ConfirmDialog({
  isOpen,
  title,
  message,
  confirmLabel = 'Confirmar',
  cancelLabel = 'Cancelar',
  tone = 'default',
  hideCancel = false,
  onConfirm,
  onCancel,
}) {
  const confirmButtonRef = useRef(null);
  const reactId = useId();
  const titleId = `confirm-dialog-title-${reactId}`;

  const handleDismiss = useCallback(() => {
    if (hideCancel) {
      onConfirm?.();
    } else {
      onCancel?.();
    }
  }, [hideCancel, onConfirm, onCancel]);

  useEffect(() => {
    if (!isOpen) return;

    confirmButtonRef.current?.focus();

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        handleDismiss();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, handleDismiss]);

  if (!isOpen) return null;

  const confirmButtonClass =
    tone === 'danger'
      ? 'h-12 rounded-xl bg-red-500/15 text-red-400 text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer hover:bg-red-500/25 transition-colors'
      : 'h-12 rounded-xl bg-accent text-black text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer hover:opacity-90 transition-opacity';

  return (
    <div
      className="fixed inset-0 z-[300] bg-black/70 flex items-end md:items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      onClick={handleDismiss}
    >
      <div
        className="w-full max-w-sm bg-surface border border-line rounded-2xl p-5 text-center mb-[var(--safe-bottom)]"
        onClick={(e) => e.stopPropagation()}
      >
        <p id={titleId} className="text-lg font-semibold text-white">
          {title}
        </p>
        {message && <p className="text-sm text-ink-2 mt-1">{message}</p>}
        <div className={`grid ${hideCancel ? 'grid-cols-1' : 'grid-cols-2'} gap-2 mt-5`}>
          {!hideCancel && (
            <button
              type="button"
              onClick={onCancel}
              className="h-12 rounded-xl bg-surface-2 hover:bg-surface-3 text-sm font-medium cursor-pointer transition-colors text-white"
            >
              {cancelLabel}
            </button>
          )}
          <button
            ref={confirmButtonRef}
            type="button"
            onClick={onConfirm}
            className={confirmButtonClass}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

const ConfirmContext = createContext(null);

export function ConfirmProvider({ children }) {
  const [dialogConfig, setDialogConfig] = useState(null);

  const confirm = useCallback((options = {}) => {
    return new Promise((resolve) => {
      setDialogConfig((prev) => {
        if (prev) {
          prev.resolve(false);
        }
        return {
          ...options,
          resolve,
        };
      });
    });
  }, []);

  const handleConfirm = useCallback(() => {
    if (dialogConfig) {
      dialogConfig.resolve(true);
      setDialogConfig(null);
    }
  }, [dialogConfig]);

  const handleCancel = useCallback(() => {
    if (dialogConfig) {
      dialogConfig.resolve(false);
      setDialogConfig(null);
    }
  }, [dialogConfig]);

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      {dialogConfig && (
        <ConfirmDialog
          isOpen={true}
          title={dialogConfig.title}
          message={dialogConfig.message}
          confirmLabel={dialogConfig.confirmLabel}
          cancelLabel={dialogConfig.cancelLabel}
          tone={dialogConfig.tone}
          hideCancel={dialogConfig.hideCancel}
          onConfirm={handleConfirm}
          onCancel={handleCancel}
        />
      )}
    </ConfirmContext.Provider>
  );
}

const fallbackConfirm = ({ title = '', message = '' } = {}) => {
  const text = title + (message ? '\n' + message : '');
  return Promise.resolve(Boolean(window.confirm?.(text)));
};

// eslint-disable-next-line react-refresh/only-export-components -- hook colocated with its provider
export function useConfirm() {
  const ctx = useContext(ConfirmContext);
  return ctx || fallbackConfirm;
}

export default ConfirmDialog;
