import React, { useState, useEffect, Suspense, lazy } from 'react';
import { motion } from 'framer-motion';

import Dashboard from './components/Dashboard';
import Auth from './components/Auth';
import { Navbar, BottomBar, ProgressTabs } from './components/layout/Navigation';
import { useAuth } from './hooks/useAuth';
import { useNotifications } from './hooks/useNotifications';
import { useHealthSync } from './hooks/useHealthSync';
import { isNativeApp } from './native/platform';
import ErrorBoundary from './components/ErrorBoundary';
import { ToastProvider } from './components/ui/Toast';
import ConfirmDialog, { ConfirmProvider } from './components/ui/ConfirmDialog';
import { ServiceWorkerUpdate } from './components/ui/ServiceWorkerUpdate';
import { OfflineBanner } from './components/ui/OfflineBanner';
import { LogoutModal } from './components/ui/LogoutModal';
import { logoutAndClearData, setupLogoutListener } from './utils/logoutUtils';
import { usePendingWorkoutRecovery } from './hooks/usePendingWorkoutRecovery';
import AppLock from './components/lock/AppLock';
import { forceDisableLock } from './utils/appLock';
import { isApiMode } from './data/source';
import { startOfflineSync } from './data/offline/bootstrap';
import AchievementCelebration from './components/achievements/AchievementCelebration';
import { ensureRouteHistory, isOverlayView, navigateTo, onRouteChange, parseView } from './navigation/appRoute';

// Vistas secundarias en diferido; se precargan en segundo plano tras iniciar sesión
const viewLoaders = {
  logger: () => import('./components/WorkoutLogger'),
  stats: () => import('./components/StatsView'),
  history: () => import('./components/HistoryView'),
  export: () => import('./components/ExportView'),
  routines: () => import('./components/RoutinesView'),
  profile: () => import('./components/ProfileView'),
  weight: () => import('./components/WeightView'),
  health: () => import('./components/HealthView'),
  achievements: () => import('./components/AchievementsView'),
  cardio: () => import('./components/CardioLogger'),
};
const WorkoutLogger = lazy(viewLoaders.logger);
const StatsView = lazy(viewLoaders.stats);
const HistoryView = lazy(viewLoaders.history);
const ExportView = lazy(viewLoaders.export);
const RoutinesView = lazy(viewLoaders.routines);
const ProfileView = lazy(viewLoaders.profile);
const WeightView = lazy(viewLoaders.weight);
const HealthView = lazy(viewLoaders.health);
const AchievementsView = lazy(viewLoaders.achievements);
const CardioLogger = lazy(viewLoaders.cardio);
const McpAuthorize = lazy(() => import('./components/McpAuthorize'));
const Landing = lazy(() => import('./components/Landing'));

// Sin sesión se enseña la landing, salvo a quien ya viene a entrar: enlace #entrar,
// consentimiento del MCP o la app instalada (ahí la landing solo estorba)
const wantsLogin = () =>
  isNativeApp()
  || window.location.hash === '#entrar'
  || window.location.pathname === '/mcp-authorize'
  || window.matchMedia?.('(display-mode: standalone)').matches === true
  || window.navigator.standalone === true;

// Pantallas principales: una vez visitadas siguen montadas (ocultas), así volver a ellas es inmediato
const TAB_VIEWS = ['dashboard', 'routines', 'stats', 'history', 'weight', 'health', 'profile', 'export', 'achievements'];

// Reintenta o recupera entrenos guardados sin conexión que no llegaron al servidor
const PendingWorkoutRecovery = ({ user }) => {
  usePendingWorkoutRecovery(user);
  return null;
};

const ViewLoadingFallback = () => (
  <div className="flex justify-center items-center py-20">
    <div className="w-6 h-6 border-2 border-accent/20 border-t-accent rounded-full animate-spin" />
  </div>
);

function App() {
  const { user, loading } = useAuth();
  useNotifications(user);
  useHealthSync(user);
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
    // Cada pantalla tiene su dirección: al recargar se queda en ella. El registro sin
    // borrador no tiene nada que recuperar, así que vuelve a Hoy.
    const fromAddress = parseView(window.location.pathname);
    return fromAddress && !isOverlayView(fromAddress) ? fromAddress : 'dashboard';
  });
  const [loggerConfig, setLoggerConfig] = useState(null);
  const [visitedViews, setVisitedViews] = useState(() => new Set(['dashboard', currentView]));
  const [logoutModalOpen, setLogoutModalOpen] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [logoutWarning, setLogoutWarning] = useState(null);
  const [logoutError, setLogoutError] = useState(null);
  const [loginRequested, setLoginRequested] = useState(wantsLogin);

  // Modo API: la cola de cambios guardados en el dispositivo se envía sola al haber red.
  useEffect(() => {
    if (user && isApiMode()) startOfflineSync();
  }, [user]);

  useEffect(() => {
    const unsubscribe = setupLogoutListener(() => {
      window.location.reload();
    });
    return () => unsubscribe();
  }, []);

  // Los botones «Entrar» de la landing son enlaces a #entrar: el botón atrás vuelve a ella
  useEffect(() => {
    const syncLoginRequest = () => setLoginRequested(wantsLogin());
    window.addEventListener('hashchange', syncLoginRequest);
    return () => window.removeEventListener('hashchange', syncLoginRequest);
  }, []);

  // Con la sesión abierta, #entrar ya no pinta nada en la barra de direcciones
  useEffect(() => {
    if (user && window.location.hash === '#entrar') {
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
    }
  }, [user]);

  const handleConfirmLogout = async (forceWipe, forgotPin = false) => {
    if (isLoggingOut) return;
    setIsLoggingOut(true);
    setLogoutError(null);
    if (forgotPin && !isApiMode()) forceDisableLock();
    const res = await logoutAndClearData({ forceWipe });
    if (!res.success) {
      setLogoutError({ message: res.errorMessage, forgotPin, forceWipe });
      setIsLoggingOut(false);
      return;
    }
    if (res.warningMessage) {
      setLogoutWarning(res.warningMessage);
      return;
    }
    window.location.reload();
  };

  // «He olvidado el PIN»: cierra la sesión y quita el bloqueo
  const handleForgotPin = () => handleConfirmLogout(false, true);

  // Precarga el código del resto de pantallas para que la primera visita no espere a la red
  useEffect(() => {
    if (!user) return;
    const timer = window.setTimeout(() => {
      Object.values(viewLoaders).forEach((load) => load().catch(() => {}));
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [user]);

  const showView = (view) => {
    if (TAB_VIEWS.includes(view)) {
      setVisitedViews((prev) => (prev.has(view) ? prev : new Set(prev).add(view)));
    }
    setCurrentView(view);
    window.scrollTo(0, 0);
  };

  const goTo = (view) => {
    showView(view);
    navigateTo(view);
  };

  // Atrás/adelante (navegador o gesto del móvil) cambia de pantalla como los botones;
  // salir del registro por atrás equivale a su botón Volver (el borrador sigue guardado).
  useEffect(() => onRouteChange((view) => {
    if (!isOverlayView(view)) setLoggerConfig(null);
    if (TAB_VIEWS.includes(view)) {
      setVisitedViews((prev) => (prev.has(view) ? prev : new Set(prev).add(view)));
    }
    setCurrentView(view);
    window.scrollTo(0, 0);
  }), []);

  // Con la sesión abierta, la dirección apunta a la pantalla de inicio y deja Hoy debajo.
  const userId = user?.uid;
  useEffect(() => {
    if (userId && window.location.pathname !== '/mcp-authorize') ensureRouteHistory(currentView);
    // Solo al entrar: después cada cambio de pantalla actualiza la dirección.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);

  // Al cerrar sesión desaparece el árbol autenticado: el aviso se muestra solo y recarga al aceptarlo
  if (logoutWarning) {
    return (
      <div className="min-h-screen bg-background">
        <ConfirmDialog
          isOpen
          title="Aviso"
          message={logoutWarning}
          confirmLabel="Entendido"
          hideCancel
          onConfirm={() => window.location.reload()}
        />
      </div>
    );
  }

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
            <div className="absolute inset-0 bg-accent/20 blur-[30px] rounded-2xl" />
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
            className="w-8 h-8 border-2 border-accent/20 border-t-accent rounded-full "
          />

          <p className="text-sm font-display font-medium text-ink-3">
            Zenith
          </p>
        </div>
      </div>
    );
  }

  if (!user) {
    if (!loginRequested) {
      return (
        <ErrorBoundary>
          <Suspense fallback={<div className="min-h-screen bg-background" />}>
            <Landing />
          </Suspense>
        </ErrorBoundary>
      );
    }
    const backToLanding = () => {
      window.history.pushState(null, '', window.location.pathname + window.location.search);
      setLoginRequested(false);
    };
    return <Auth onBack={window.location.hash === '#entrar' ? backToLanding : undefined} />;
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
  const requestLogout = () => {
    setLogoutError(null);
    setLogoutModalOpen(true);
  };

  const startLogger = (config = null) => {
    setLoggerConfig(config);
    goTo('logger');
  };

  const closeLogger = () => {
    setLoggerConfig(null);
    goTo('dashboard');
  };

  const renderTab = (view) => {
    switch (view) {
      case 'dashboard': return <Dashboard onNavigate={startLogger} onViewChange={goTo} isActive={currentView === 'dashboard'} />;
      case 'history': return <HistoryView onEditCardio={(data) => { setLoggerConfig({ editData: data }); goTo('cardio'); }} onEditWorkout={(data) => { setLoggerConfig({ editData: data }); goTo('logger'); }} />;
      case 'routines': return <RoutinesView onStartRoutine={(routine) => startLogger({ routine })} onEditRoutine={(routine) => startLogger({ isEditingRoutine: true, routine })} />;
      case 'stats': return <StatsView />;
      case 'export': return <ExportView />;
      case 'profile': return <ProfileView onLogout={requestLogout} />;
      case 'weight': return <WeightView />;
      case 'health': return <HealthView />;
      case 'achievements': return <AchievementsView />;
      default: return null;
    }
  };

  return (
    <ToastProvider key={isApiMode() ? user.uid : undefined}>
      <ConfirmProvider>
        <AppLock
          onForgotPin={handleForgotPin}
          isLoggingOut={isLoggingOut}
          logoutError={logoutError?.forgotPin ? logoutError.message : null}
        />
        <PendingWorkoutRecovery user={user} />
        <div className="min-h-screen bg-background text-white selection:bg-accent/30 font-sans overflow-x-hidden">
          <div className="app-glow" aria-hidden="true" />
          <OfflineBanner userId={user.uid} />
          <ServiceWorkerUpdate />
          {!isLoggerView && (
            <>
                <Navbar onNavigate={goTo} currentView={currentView} onLogout={requestLogout} />
                <BottomBar onNavigate={goTo} currentView={currentView} />
            </>
          )}

          <main id="main-content" className={`relative ${!isLoggerView ? "pb-[calc(4rem+var(--safe-bottom))] md:pb-0" : ""}`}>
            {!isLoggerView && <ProgressTabs onNavigate={goTo} currentView={currentView} />}

            {TAB_VIEWS.filter((view) => visitedViews.has(view)).map((view) => (
              <div key={view} hidden={currentView !== view} className="view-enter">
                <ErrorBoundary>
                  <Suspense fallback={<ViewLoadingFallback />}>{renderTab(view)}</Suspense>
                </ErrorBoundary>
              </div>
            ))}

            {isLoggerView && (
              <div key={currentView} className="view-enter">
                <ErrorBoundary>
                  <Suspense fallback={<ViewLoadingFallback />}>
                    {currentView === 'logger' && <WorkoutLogger onBack={closeLogger} config={loggerConfig} editData={loggerConfig?.editData} />}
                    {currentView === 'cardio' && <CardioLogger onBack={closeLogger} editData={loggerConfig?.editData} />}
                  </Suspense>
                </ErrorBoundary>
              </div>
            )}
          </main>

          {/* Celebración de logros nuevos al guardar un entreno */}
          <AchievementCelebration />

          <LogoutModal
            isOpen={logoutModalOpen}
            onClose={() => setLogoutModalOpen(false)}
            onConfirmLogout={handleConfirmLogout}
            isLoggingOut={isLoggingOut}
            error={logoutError?.forgotPin === false ? logoutError : null}
          />
        </div>
      </ConfirmProvider>
    </ToastProvider>
  );
}


export default App;
