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
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-background flex flex-col items-center justify-center px-6 text-center">
          <div className="p-4 bg-red-500/10 rounded-2xl mb-6">
            <AlertTriangle size={32} className="text-red-400" />
          </div>
          <h1 className="text-2xl font-display font-black text-white uppercase tracking-tight mb-2">
            Algo salió mal
          </h1>
          <p className="text-white/40 text-sm mb-8 max-w-xs">
            {this.state.error?.message || 'Error inesperado en la aplicación.'}
          </p>
          <button
            onClick={() => this.setState({ hasError: false, error: null })}
            className="px-6 py-3 bg-accent text-black font-black text-xs uppercase tracking-widest rounded-xl hover:opacity-90 transition-opacity"
          >
            Reintentar
          </button>
        </div>
      );
    }

    return this.props.children;
  }
}

export default ErrorBoundary;
