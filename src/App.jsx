import React, { useState, useEffect } from 'react';
import { signOut } from 'firebase/auth';
import { db, auth } from './firebase';
import { collection, query, where, getDocs, orderBy } from 'firebase/firestore';
import { Layout, List, PieChart, Power, Zap, BarChart3, TrendingUp, Download, Hexagon } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';

import WorkoutLogger from './components/WorkoutLogger';
import StatsView from './components/StatsView';
import HistoryView from './components/HistoryView';
import ExportView from './components/ExportView';
import Auth from './components/Auth';
import { useAuth } from './hooks/useAuth';
import { Card } from './components/ui/Card';
import { Button } from './components/ui/Button';
import { Badge } from './components/ui/Badge';

const Navbar = ({ onNavigate, currentView, onLogout }) => (
  <nav className="flex justify-between items-center px-6 py-4 md:py-6 sticky top-0 z-[100] bg-background/80 backdrop-blur-xl border-b border-white/5" role="navigation" aria-label="Navegación principal">
    <div 
      className="flex items-center gap-3 cursor-pointer group" 
      onClick={() => onNavigate('dashboard')}
      role="button"
      tabIndex="0"
      onKeyDown={(e) => e.key === 'Enter' && onNavigate('dashboard')}
    >
      <div className="relative flex items-center justify-center w-8 h-8 rounded-xl bg-accent/10 text-accent group-hover:bg-accent group-hover:text-black transition-all duration-500 shadow-[0_0_20px_rgba(var(--accent-rgb),0.2)]">
        <Hexagon size={18} fill="currentColor" className="absolute" />
      </div>
      <span className="font-display font-black tracking-tighter text-xl uppercase italic">ZENITH</span>
    </div>
    
    {/* Navegación Escritorio */}
    <div className="hidden md:flex gap-2 items-center text-white/40">
      {[
        { id: 'dashboard', label: 'Panel', icon: Layout },
        { id: 'history', label: 'Historial', icon: List },
        { id: 'stats', label: 'Análisis', icon: PieChart },
        { id: 'export', label: 'Ajustes', icon: Download },
      ].map((item) => (
        <button 
          key={item.id}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-[0.65rem] font-black uppercase tracking-[0.2em] transition-all duration-300 border cursor-pointer ${currentView === item.id ? 'bg-accent/10 text-accent border-accent/30 shadow-[0_0_15px_rgba(var(--accent-rgb),0.1)]' : 'border-transparent hover:border-white/10 hover:bg-white/5 hover:text-white'}`} 
          onClick={() => onNavigate(item.id)}
        >
          <item.icon size={14} /> 
          <span>{item.label}</span>
        </button>
      ))}
      
      <div className="w-[1px] h-6 bg-white/10 mx-4" aria-hidden="true"></div>
      
      <button 
        className="p-3 rounded-xl border border-transparent text-red-500/40 hover:text-red-500 hover:bg-red-500/10 hover:border-red-500/20 transition-all cursor-pointer" 
        onClick={onLogout}
        title="Cerrar sesión"
      >
        <Power size={18} />
      </button>
    </div>

    {/* Logout en móvil (esquina superior) */}
    <button 
        className="md:hidden p-2 text-white/20 active:text-red-500 transition-colors" 
        onClick={onLogout}
    >
        <Power size={20} />
    </button>
  </nav>
);

const BottomBar = ({ onNavigate, currentView }) => (
    <div className="md:hidden fixed bottom-0 left-0 right-0 z-[150] bg-black/80 backdrop-blur-2xl border-t border-white/5 px-6 pb-8 pt-4 flex justify-between items-center shadow-[0_-20px_50px_rgba(0,0,0,0.5)]">
      {[
        { id: 'dashboard', label: 'INICIO', icon: Layout },
        { id: 'history', label: 'HISTORIAL', icon: List },
        { id: 'stats', label: 'MÉTRICAS', icon: PieChart },
        { id: 'export', label: 'DATA', icon: Download },
      ].map((item) => (
        <button 
          key={item.id}
          className={`flex flex-col items-center gap-1.5 transition-all active:scale-90 ${currentView === item.id ? 'text-accent' : 'text-white/20'}`} 
          onClick={() => onNavigate(item.id)}
        >
          <item.icon size={22} strokeWidth={currentView === item.id ? 2.5 : 2} /> 
          <span className="text-[0.5rem] font-black tracking-widest leading-none">{item.label}</span>
        </button>
      ))}
    </div>
);

const Dashboard = ({ onNavigate }) => {
  const [metrics, setMetrics] = useState({ 
    totalVolumeWeek: 0, 
    sessionsWeek: 0,
    consistencyScore: 0,
    targetSessions: 4 // Meta semanal por defecto
  });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchGlobalData = async () => {
      if (!auth.currentUser) return;
      try {
        // 1. Obtener preferencias del usuario (Meta semanal)
        let target = 4;
        const { getDoc, doc } = await import('firebase/firestore');
        const settingsRef = doc(db, 'user_settings', auth.currentUser.uid);
        const settingsSnap = await getDoc(settingsRef);
        if (settingsSnap.exists()) {
            if (settingsSnap.data().weeklyTarget) {
                target = settingsSnap.data().weeklyTarget;
            } else if (settingsSnap.data().monthlyTarget) {
                target = Math.max(1, Math.round(settingsSnap.data().monthlyTarget / 4)); // Migración temporal
            }
        }

        // 2. Obtener Entrenamientos
        const q = query(
          collection(db, 'workouts'),
          where('userId', '==', auth.currentUser.uid),
          orderBy('createdAt', 'desc')
        );
        const querySnapshot = await getDocs(q);
        const workouts = querySnapshot.docs.map(doc => ({
            ...doc.data(),
            createdAt: doc.data().createdAt?.toDate() || new Date()
        }));

        // 3. Calcular inicio de semana (Lunes)
        const now = new Date();
        const dayOfWeek = now.getDay(); 
        const diffToMonday = now.getDate() - dayOfWeek + (dayOfWeek === 0 ? -6 : 1);
        const firstDayOfWeek = new Date(now.getFullYear(), now.getMonth(), diffToMonday);
        firstDayOfWeek.setHours(0, 0, 0, 0);
        
        const weekWorkouts = workouts.filter(w => w.createdAt >= firstDayOfWeek);
        const weekVolume = weekWorkouts.reduce((acc, w) => {
          return acc + (w.exercises?.reduce((eAcc, ex) => {
            return eAcc + (ex.sets?.reduce((sAcc, s) => sAcc + (Number(s.weight) * Number(s.reps) || 0), 0) || 0);
          }, 0) || 0);
        }, 0);

        const consistency = Math.min((weekWorkouts.length / target) * 100, 100);

        setMetrics({ 
          totalVolumeWeek: (weekVolume / 1000).toFixed(1), 
          sessionsWeek: weekWorkouts.length,
          consistencyScore: Math.round(consistency),
          targetSessions: target
        });
      } catch (err) {
        console.error(err);
      } finally {
        setLoading(false);
      }
    };
    fetchGlobalData();
  }, []);

  return (
    <div className="max-w-[1600px] mx-auto px-4 md:px-[5%] py-8 md:py-16 select-none">
      {/* Hero Section */}
      <motion.header 
        initial={{ opacity: 0, y: -10 }}
        animate={{ opacity: 1, y: 0 }}
        className="mb-12 md:mb-20 flex flex-col md:flex-row md:items-end justify-between gap-8"
      >
        <div className="flex-1 text-center md:text-left">
            <div className="flex items-center justify-center md:justify-start gap-2 mb-4">
                <Zap size={14} className="text-accent" />
                <Badge variant="muted" className="text-[0.55rem] md:text-xs tracking-[0.2em] font-black uppercase">Resumen Global</Badge>
            </div>
            <h1 className="text-5xl md:text-9xl font-display font-black leading-[0.85] tracking-tighter bg-zenith-gradient bg-clip-text text-transparent uppercase py-1">
            ESTADO DE<br/>PROGRESO.
            </h1>
        </div>
        <div className="hidden md:block flex-shrink-0">
            <Button 
                onClick={() => onNavigate('logger')} 
                className="px-16 py-8 text-lg font-black italic shadow-[0_20px_50px_rgba(var(--accent-rgb),0.3)] bg-accent text-black border-none" 
                icon={Zap}
            >
                Nueva Sesión
            </Button>
        </div>
      </motion.header>

      {/* Botón Flotante en Móvil */}
      <button 
        onClick={() => onNavigate('logger')}
        className="md:hidden fixed bottom-28 right-6 z-[160] w-16 h-16 rounded-2xl bg-accent text-black flex items-center justify-center shadow-[0_15px_40px_rgba(var(--accent-rgb),0.5)] active:scale-90 transition-transform"
      >
        <Zap size={28} fill="currentColor" />
      </button>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 md:gap-12 pb-24 md:pb-0" role="main">
        {/* Columna Lateral - Resumen Primero de nuevo */}
        <aside className="xl:col-span-4 space-y-6 md:space-y-12 order-first md:order-last">
            {/* 1. Resumen Semanal - Vuelve arriba */}
            <Card className="border-accent/10 bg-gradient-to-br from-white/[0.03] to-transparent p-8 md:p-10 rounded-3xl md:rounded-[2.5rem]">
                <div className="flex justify-between items-center mb-10">
                    <h2 className="text-[0.65rem] font-black text-white/30 tracking-[0.3em] uppercase">RENDIMIENTO SEMANAL</h2>
                    <Badge variant="primary" className="text-[0.5rem] font-black">EN CURSO</Badge>
                </div>
                
                <div className="text-center mb-12">
                    <div className="text-7xl md:text-8xl font-display font-black text-white tracking-tighter leading-none italic">{metrics.totalVolumeWeek}</div>
                    <div className="text-[0.6rem] font-black text-accent tracking-[0.4em] mt-4 uppercase leading-tight">Toneladas esta semana</div>
                </div>
                
                <div className="space-y-8 md:space-y-12">
                    <div role="progressbar" aria-valuenow={metrics.consistencyScore} aria-valuemin="0" aria-valuemax="100">
                        <div className="flex justify-between text-[0.65rem] font-black uppercase mb-4 tracking-widest">
                            <span className="text-white/30 font-bold italic">Meta Semanal</span>
                            <span className="text-accent">{metrics.consistencyScore}%</span>
                        </div>
                        <div className="h-2.5 w-full bg-white/5 rounded-full overflow-hidden border border-white/5">
                            <motion.div 
                                initial={{ width: 0 }}
                                animate={{ width: `${metrics.consistencyScore}%` }}
                                className="h-full bg-accent shadow-[0_0_25px_rgba(var(--accent-rgb),0.8)]"
                            />
                        </div>
                    </div>
                    
                    <div className="grid grid-cols-3 gap-4 border-t border-white/5 pt-8">
                        <div className="text-center">
                            <p className="text-[0.55rem] font-black text-white/20 uppercase mb-2 tracking-widest">Hechas</p>
                            <p className="text-2xl font-display font-black italic">{metrics.sessionsWeek}</p>
                        </div>
                        <div className="text-center border-x border-white/5">
                            <p className="text-[0.55rem] font-black text-white/20 uppercase mb-2 tracking-widest">Meta</p>
                            <p className="text-2xl font-display font-black text-white/30 italic">{metrics.targetSessions}</p>
                        </div>
                        <div className="text-center">
                            <p className="text-[0.55rem] font-black text-white/20 uppercase mb-2 tracking-widest">Restan</p>
                            <p className="text-2xl font-display font-black text-accent italic">{Math.max(metrics.targetSessions - metrics.sessionsWeek, 0)}</p>
                        </div>
                    </div>
                </div>
            </Card>

            {/* 2. Equilibrio Muscular - Vuelve a su sitio */}
            <Card className="p-0 overflow-hidden min-h-[350px] md:min-h-[450px] rounded-3xl md:rounded-[2.5rem] border-white/5 bg-white/[0.01]">
                <div className="p-6 md:p-8 flex items-center gap-4 border-b border-white/5 bg-white/[0.02]">
                    <div className="p-2 bg-accent/10 rounded-xl">
                        <PieChart size={16} className="text-accent" />
                    </div>
                    <h2 className="text-[0.65rem] font-black tracking-[0.2em] text-white/60 uppercase">Equilibrio Muscular</h2>
                </div>
                <div className="p-6 md:p-10 h-[300px] md:h-[350px]">
                    <StatsView embed type="muscle" />
                </div>
            </Card>
        </aside>

        {/* Columna Principal - Gráficas de Tendencia */}
        <section className="xl:col-span-8 space-y-6 md:space-y-12">
            <Card className="p-0 overflow-hidden min-h-[400px] md:min-h-[600px] rounded-3xl md:rounded-[2.5rem] border-white/5">
                <div className="p-6 md:p-8 flex justify-between items-center border-b border-white/5 bg-white/[0.02]">
                    <div className="flex items-center gap-4">
                        <div className="p-2 bg-accent/10 rounded-xl">
                            <TrendingUp size={16} className="text-accent" />
                        </div>
                        <h2 className="text-[0.65rem] font-black tracking-[0.2em] text-white/60 uppercase leading-tight">Tendencia de Carga Histórica</h2>
                    </div>
                </div>
                <div className="p-4 md:p-10 h-[350px] md:h-[500px]">
                    <StatsView embed type="volume" />
                </div>
            </Card>

            <Card className="p-0 overflow-hidden rounded-3xl md:rounded-[2.5rem] border-white/5">
                <div className="p-6 md:p-8 flex items-center gap-4 border-b border-white/5 bg-white/[0.02]">
                    <div className="p-2 bg-accent/10 rounded-xl">
                        <BarChart3 size={16} className="text-accent" />
                    </div>
                    <h2 className="text-[0.65rem] font-black tracking-[0.2em] text-white/60 uppercase">Consistencia Semanal</h2>
                </div>
                <div className="p-4 md:p-10 h-[250px] md:h-[320px]">
                    <StatsView embed type="frequency" />
                </div>
            </Card>
        </section>
      </div>
    </div>
  );
};

function App() {
  const { user, loading } = useAuth();
  const [currentView, setCurrentView] = useState('dashboard');

  if (loading) {
    return (
      <div className="bg-background h-screen flex flex-col justify-center items-center" aria-busy="true" aria-live="polite">
        <motion.div 
          animate={{ rotate: 360 }}
          transition={{ duration: 1.2, repeat: Infinity, ease: "linear" }}
          className="w-10 h-10 border-2 border-accent/20 border-t-accent rounded-full mb-6 shadow-[0_0_30px_rgba(var(--accent-rgb),0.2)]"
        />
        <h1 className="text-white font-display font-black text-[0.65rem] tracking-[0.4em] uppercase opacity-40 italic">
          Iniciando Zenith Fit...
        </h1>
      </div>
    );
  }

  if (!user) {
    return <Auth />;
  }

  const isLoggerView = currentView === 'logger';

  return (
    <div className="min-h-screen bg-background text-white selection:bg-accent/30 font-sans overflow-x-hidden">
      {!isLoggerView && (
        <>
            <Navbar onNavigate={setCurrentView} currentView={currentView} onLogout={() => signOut(auth)} />
            <BottomBar onNavigate={setCurrentView} currentView={currentView} />
        </>
      )}
      
      <main id="main-content">
        <AnimatePresence mode="wait">
          <motion.div
            key={currentView}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.3 }}
          >
            {currentView === 'dashboard' && <Dashboard onNavigate={setCurrentView} />}
            {currentView === 'logger' && <WorkoutLogger onBack={() => setCurrentView('dashboard')} />}
            {currentView === 'history' && <HistoryView />}
            {currentView === 'stats' && <StatsView />}
            {currentView === 'export' && <ExportView />}
          </motion.div>
        </AnimatePresence>
      </main>
    </div>
  );
}

export default App;
