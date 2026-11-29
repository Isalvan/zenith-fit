import React, { useEffect, useState } from 'react';

// «hace 5 s» / «hace 2 min» a partir del instante del último guardado.
const formatSavedAgo = (savedAt, now = Date.now()) => {
  const seconds = Math.max(0, Math.floor((now - savedAt) / 1000));
  if (seconds < 60) return `hace ${Math.floor(seconds / 5) * 5} s`;
  return `hace ${Math.floor(seconds / 60)} min`;
};

/* Indicador discreto del borrador: «Guardado hace 5 s» o «Sin guardar» si falló la escritura */
const DraftSavedIndicator = ({ savedAt, unsaved = false }) => {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const interval = window.setInterval(() => setNow(Date.now()), 5000);
    return () => window.clearInterval(interval);
  }, []);

  if (unsaved) return <span data-testid="draft-status" className="text-xs text-amber-400">Sin guardar</span>;
  if (!savedAt) return null;
  return <span data-testid="draft-status" className="text-xs text-ink-3">Guardado {formatSavedAgo(savedAt, Math.max(now, savedAt))}</span>;
};

export default DraftSavedIndicator;
