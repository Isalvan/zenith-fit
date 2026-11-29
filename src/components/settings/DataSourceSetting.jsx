import React from 'react';
import { getDataSource, setDataSource } from '../../data/source';

// Interruptor de la fuente de datos durante la migración a aether-backend.
// Cambiarlo recarga la app: cada fuente tiene su propia sesión.
const DataSourceSetting = () => {
  const current = getDataSource();
  // En la app publicada solo aparece si se pide (o si ya se está usando la API).
  const visible = import.meta.env.DEV || import.meta.env.VITE_SHOW_DATA_SOURCE === 'true' || current === 'api';
  if (!visible) return null;
  const choose = (source) => {
    if (source === current) return;
    setDataSource(source);
    window.location.reload();
  };
  const option = (source, label) => (
    <button
      type="button"
      onClick={() => choose(source)}
      aria-pressed={current === source}
      className={`flex-1 py-2 text-xs font-semibold rounded-xl transition-all cursor-pointer ${current === source ? 'bg-accent text-black' : 'text-ink-2 hover:text-white'}`}
    >
      {label}
    </button>
  );
  return (
    <section className="mb-6 rounded-2xl border border-line bg-surface p-4">
      <h2 className="font-semibold text-white">Fuente de datos</h2>
      <p className="mt-1 text-sm text-ink-2">
        Firebase es la fuente de siempre. «Backend» usa aether-backend (pruebas de la migración): sus datos son otros hasta que se importen.
      </p>
      <div className="mt-3 flex bg-surface-2 p-1 rounded-xl max-w-sm">
        {option('firestore', 'Firebase')}
        {option('api', 'Backend')}
      </div>
    </section>
  );
};

export default DataSourceSetting;
