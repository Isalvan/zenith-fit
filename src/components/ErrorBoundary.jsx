import React from 'react';
import { AlertTriangle } from 'lucide-react';

class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, info) {
    console.error('ErrorBoundary caught:', error, info.componentStack);
    // If a new version was deployed, the old JS chunk hashes fail to fetch. Force auto-reload once.
    if (error?.name === 'TypeError' && error?.message?.includes('Failed to fetch dynamically imported module')) {
      const lastReload = sessionStorage.getItem('zenith_chunk_reload');
      const now = Date.now();
      if (!lastReload || now - Number(lastReload) > 10000) {
        sessionStorage.setItem('zenith_chunk_reload', String(now));
        window.location.reload();
      }
    }
  }

  render() {
    if (this.state.hasError) {
      const isChunkError = this.state.error?.message?.includes('Failed to fetch dynamically imported module');
      return (
        <div className="min-h-[50vh] bg-background flex flex-col items-center justify-center px-6 text-center">
          <div className="p-4 bg-red-500/10 rounded-2xl mb-6">
            <AlertTriangle size={32} className="text-red-400" />
          </div>
          <h1 className="text-2xl font-display font-black text-white uppercase tracking-tight mb-2">
            {isChunkError ? 'Nueva versión disponible' : 'Algo salió mal'}
          </h1>
          <p className="text-white/40 text-sm mb-8 max-w-xs">
            {isChunkError 
              ? 'Se ha desplegado una actualización de ZenithFit. Recarga para obtener la última versión.' 
              : (this.state.error?.message || 'Error inesperado en la aplicación.')}
          </p>
          <button
            onClick={() => {
              if (isChunkError) {
                window.location.reload();
              } else {
                this.setState({ hasError: false, error: null });
              }
            }}
            className="px-6 py-3 bg-accent text-black font-black text-xs uppercase tracking-widest rounded-xl hover:opacity-90 transition-opacity cursor-pointer"
          >
            {isChunkError ? 'Actualizar ahora' : 'Reintentar'}
          </button>
        </div>
      );
    }

    return this.props.children;
  }
}

export default ErrorBoundary;
