import React, { useState } from 'react';
import { signOut } from 'firebase/auth';
import { auth } from './firebase';
import { motion, AnimatePresence } from 'framer-motion';

import WorkoutLogger from './components/WorkoutLogger';
import StatsView from './components/StatsView';
import HistoryView from './components/HistoryView';
import ExportView from './components/ExportView';
import Auth from './components/Auth';
import Dashboard from './components/Dashboard';
import RoutinesView from './components/RoutinesView';
import ProfileView from './components/ProfileView';
import AchievementsView from './components/AchievementsView';
import { Navbar, BottomBar } from './components/layout/Navigation';
import { useAuth } from './hooks/useAuth';
import { useNotifications } from './hooks/useNotifications';
import ErrorBoundary from './components/ErrorBoundary';
import { ToastProvider } from './components/ui/Toast';
import { OfflineBanner } from './components/ui/OfflineBanner';

function App() {
  const { user, loading } = useAuth();
  useNotifications();
  const [currentView, setCurrentView] = useState('dashboard');
  const [loggerConfig, setLoggerConfig] = useState(null);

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
              <ErrorBoundary>
                {currentView === 'dashboard' && <Dashboard onNavigate={startLogger} onViewChange={setCurrentView} />}
                {currentView === 'logger' && <WorkoutLogger onBack={closeLogger} config={loggerConfig} />}
                {currentView === 'history' && <HistoryView />}
                {currentView === 'routines' && <RoutinesView onStartRoutine={(routine) => startLogger({ routine })} onEditRoutine={(routine) => startLogger({ isEditingRoutine: true, routine })} />}
                {currentView === 'stats' && <StatsView />}
                {currentView === 'export' && <ExportView />}
                {currentView === 'profile' && <ProfileView />}
                {currentView === 'achievements' && <AchievementsView />}
              </ErrorBoundary>
            </motion.div>
          </AnimatePresence>
        </main>
      </div>
    </ToastProvider>
  );
}

export default App;
