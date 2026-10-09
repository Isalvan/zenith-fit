import React, { useState, useEffect, Suspense, lazy } from 'react';
import { motion, AnimatePresence } from 'framer-motion';

import Dashboard from './components/Dashboard';
import Auth from './components/Auth';
import { Navbar, BottomBar } from './components/layout/Navigation';
import { useAuth } from './hooks/useAuth';
import { useNotifications } from './hooks/useNotifications';
import ErrorBoundary from './components/ErrorBoundary';
import { ToastProvider } from './components/ui/Toast';
import { OfflineBanner } from './components/ui/OfflineBanner';
import { LogoutModal } from './components/ui/LogoutModal';
import { logoutAndClearData, setupLogoutListener } from './utils/logoutUtils';

// Lazy load secondary views for instant mobile startup
const WorkoutLogger = lazy(() => import('./components/WorkoutLogger'));
const StatsView = lazy(() => import('./components/StatsView'));
const HistoryView = lazy(() => import('./components/HistoryView'));
const ExportView = lazy(() => import('./components/ExportView'));
const RoutinesView = lazy(() => import('./components/RoutinesView'));
const ProfileView = lazy(() => import('./components/ProfileView'));
const WeightView = lazy(() => import('./components/WeightView'));
const AchievementsView = lazy(() => import('./components/AchievementsView'));
const CardioLogger = lazy(() => import('./components/CardioLogger'));
const McpAuthorize = lazy(() => import('./components/McpAuthorize'));

const ViewLoadingFallback = () => (
  <div className="flex justify-center items-center py-20">
    <div className="w-6 h-6 border-2 border-accent/20 border-t-accent rounded-full animate-spin" />
  </div>
);

function App() {
  const { user, loading } = useAuth();
  useNotifications();
  const [currentView, setCurrentView] = useState(() => {
    try {
      const draft = localStorage.getItem('zenith_workout_draft');
      if (draft) {
        const parsed = JSON.parse(draft);
        if (parsed.exercises && parsed.exercises.length > 0) {
          return 'logger';
        }
      }
    } catch (e) {
      console.error('Error reading draft on init', e);
    }
    return 'dashboard';
  });
  const [loggerConfig, setLoggerConfig] = useState(null);
  const [logoutModalOpen, setLogoutModalOpen] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  useEffect(() => {
    const unsubscribe = setupLogoutListener(() => {
      window.location.reload();
    });
    return () => unsubscribe();
  }, []);

  const handleConfirmLogout = async (forceWipe) => {
    setIsLoggingOut(true);
    const res = await logoutAndClearData({ forceWipe });
    if (res.warningMessage) {
      alert(res.warningMessage);
    }
    window.location.reload();
  };

  if (loading) {
    return (
      <div
        className="bg-background h-screen flex flex-col justify-center items-center relative overflow-hidden"
        aria-busy="true"
        aria-live="polite"
      >
        {/* Background grid — same motif as Auth */}
        <div className="absolute inset-0 opacity-[0.07] pointer-events-none">
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,_#00EEFF_1px,_transparent_1px)] [background-size:40px_40px]" />
          <div className="absolute inset-0 bg-gradient-to-b from-background via-transparent to-background" />
        </div>
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[400px] h-[400px] bg-accent/5 blur-[100px] rounded-full pointer-events-none" />

        <div className="relative z-10 flex flex-col items-center gap-8">
          {/* Logo */}
          <div className="relative">
            <div className="absolute inset-0 bg-accent/20 blur-[30px] rounded-3xl" />
            <div className="relative w-16 h-16 rounded-2xl bg-accent/10 border border-accent/20 flex items-center justify-center overflow-hidden p-2">
              <img
                src="/zenithfit-logo.png"
                alt="Zenith"
                className="w-full h-full object-contain"
                style={{ filter: 'drop-shadow(0 0 6px rgba(0,238,255,0.5))' }}
              />
            </div>
          </div>

          {/* Spinner */}
          <motion.div
            animate={{ rotate: 360 }}
            transition={{ duration: 1.2, repeat: Infinity, ease: 'linear' }}
            className="w-8 h-8 border-2 border-accent/20 border-t-accent rounded-full shadow-[0_0_15px_rgba(0,238,255,0.15)]"
          />

          <p className="text-[0.55rem] font-display font-black tracking-[0.5em] uppercase text-white/20 italic">
            ZENITH FIT
          </p>
        </div>
      </div>
    );
  }

  if (!user) {
    return <Auth />;
  }

  // Consentimiento OAuth del MCP (ChatGPT u otros clientes): pantalla independiente.
  if (window.location.pathname === '/mcp-authorize') {
    return (
      <Suspense fallback={<ViewLoadingFallback />}>
        <McpAuthorize />
      </Suspense>
    );
  }

  const isLoggerView = currentView === 'logger' || currentView === 'cardio';

  const startLogger = (config = null) => {
    setLoggerConfig(config);
    setCurrentView('logger');
  };

  const closeLogger = () => {
    setLoggerConfig(null);
    setCurrentView('dashboard');
  };

  return (
    <ToastProvider>
      <div className="min-h-screen bg-background text-white selection:bg-accent/30 font-sans overflow-x-hidden">
        <OfflineBanner />
        {!isLoggerView && (
          <>
              <Navbar onNavigate={setCurrentView} currentView={currentView} onLogout={() => setLogoutModalOpen(true)} />
              <BottomBar onNavigate={setCurrentView} currentView={currentView} />
          </>
        )}

        <main id="main-content" className={!isLoggerView ? "pb-28 md:pb-0" : ""}>
          <AnimatePresence mode="wait">
            <motion.div
              key={currentView}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.3 }}
            >
              <ErrorBoundary>
                <Suspense fallback={<ViewLoadingFallback />}>
                  {currentView === 'dashboard' && <Dashboard onNavigate={startLogger} onViewChange={setCurrentView} />}
                  {currentView === 'logger' && <WorkoutLogger onBack={closeLogger} config={loggerConfig} editData={loggerConfig?.editData} />}
                  {currentView === 'cardio' && <CardioLogger onBack={closeLogger} editData={loggerConfig?.editData} />}
                  {currentView === 'history' && <HistoryView onEditCardio={(data) => { setLoggerConfig({ editData: data }); setCurrentView('cardio'); }} onEditWorkout={(data) => { setLoggerConfig({ editData: data }); setCurrentView('logger'); }} />}
                  {currentView === 'routines' && <RoutinesView onStartRoutine={(routine) => startLogger({ routine })} onEditRoutine={(routine) => startLogger({ isEditingRoutine: true, routine })} />}
                  {currentView === 'stats' && <StatsView />}
                  {currentView === 'export' && <ExportView />}
                  {currentView === 'profile' && <ProfileView onNavigate={setCurrentView} />}
                  {currentView === 'weight' && <WeightView />}
                  {currentView === 'achievements' && <AchievementsView />}
                </Suspense>
              </ErrorBoundary>
            </motion.div>
          </AnimatePresence>
        </main>

        <LogoutModal
          isOpen={logoutModalOpen}
          onClose={() => setLogoutModalOpen(false)}
          onConfirmLogout={handleConfirmLogout}
          isLoggingOut={isLoggingOut}
        />
      </div>
    </ToastProvider>
  );
}

export default App;
