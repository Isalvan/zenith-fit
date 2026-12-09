import React from 'react';
import { Home, List, PieChart, Power, ClipboardList, User, Scale, TrendingUp, LogOut, Settings, HeartPulse } from 'lucide-react';
import { motion } from 'framer-motion';
import { BentoMenu } from './BentoMenu';
import { NavFlame } from '../rewards/RewardPerks';

const PROGRESS_VIEWS = ['stats', 'weight', 'health'];
const PROFILE_VIEWS = ['profile', 'export', 'achievements'];

export const Navbar = ({ onNavigate, currentView, onLogout }) => (
  <nav className="flex justify-between items-center px-4 md:px-6 py-3 md:py-5 sticky top-0 z-[100] bg-background/90 backdrop-blur-md border-b border-line" role="navigation" aria-label="Navegación principal">
    <div
      className="flex items-center gap-2.5 cursor-pointer"
      onClick={() => onNavigate('dashboard')}
      role="button"
      tabIndex="0"
      onKeyDown={(e) => e.key === 'Enter' && onNavigate('dashboard')}
    >
      <div className="flex items-center justify-center w-8 h-8 rounded-lg bg-accent/10 overflow-hidden p-1.5">
        <img src="/zenithfit-logo.png" alt="" className="w-full h-full object-contain" />
      </div>
      <span className="font-display font-bold tracking-tight text-lg">Zenith</span>
    </div>
    <div className="md:hidden flex-1 flex justify-end pr-1"><NavFlame onClick={() => onNavigate('dashboard')} /></div>

    {/* Navegación Escritorio */}
    <div className="hidden md:flex gap-1 items-center">
      {[
        { id: 'dashboard', label: 'Hoy', icon: Home },
        { id: 'routines', label: 'Rutinas', icon: ClipboardList },
        { id: 'history', label: 'Historial', icon: List },
        { id: 'stats', label: 'Análisis', icon: PieChart },
        { id: 'weight', label: 'Peso', icon: Scale },
        { id: 'health', label: 'Salud', icon: HeartPulse },
        { id: 'profile', label: 'Perfil', icon: User },
        { id: 'export', label: 'Ajustes', icon: Settings },
      ].map((item) => (
        <button
          key={item.id}
          className={`flex items-center gap-2 px-3.5 py-2 rounded-lg text-sm font-medium transition-colors cursor-pointer ${currentView === item.id ? 'bg-accent/10 text-accent' : 'text-ink-2 hover:bg-white/5 hover:text-white'}`}
          onClick={() => onNavigate(item.id)}
          aria-current={currentView === item.id ? 'page' : undefined}
        >
          <item.icon size={16} />
          <span>{item.label}</span>
        </button>
      ))}

      <div className="w-px h-6 bg-line mx-3" aria-hidden="true"></div>

      <NavFlame onClick={() => onNavigate('dashboard')} />
      <BentoMenu />

      <button
        className="p-2.5 rounded-lg text-ink-3 hover:text-red-400 hover:bg-red-500/10 transition-colors cursor-pointer"
        onClick={onLogout}
        title="Cerrar sesión"
        aria-label="Cerrar sesión"
      >
        <Power size={18} />
      </button>
    </div>

    <div className="md:hidden flex items-center gap-1">
      <BentoMenu />
      <button
        type="button"
        onClick={() => onNavigate('export')}
        className={`h-10 w-10 rounded-lg flex items-center justify-center transition-colors cursor-pointer ${currentView === 'export' ? 'text-accent' : 'text-ink-2'}`}
        aria-label="Ajustes"
      >
        <Settings size={22} />
      </button>
    </div>
  </nav>
);

export const BottomBar = ({ onNavigate, currentView }) => {
  const items = [
    { id: 'dashboard', label: 'Hoy', icon: Home, active: currentView === 'dashboard' },
    { id: 'routines', label: 'Rutinas', icon: ClipboardList, active: currentView === 'routines' },
    { id: 'stats', label: 'Progreso', icon: TrendingUp, active: PROGRESS_VIEWS.includes(currentView) },
    { id: 'history', label: 'Historial', icon: List, active: currentView === 'history' },
    { id: 'profile', label: 'Perfil', icon: User, active: PROFILE_VIEWS.includes(currentView) },
  ];

  return (
    <nav className="md:hidden bottom-dock" aria-label="Secciones">
      <div className="flex items-stretch h-16 px-1">
        {items.map((item) => (
          <button
            key={item.id}
            className={`flex-1 min-w-0 flex flex-col items-center justify-center gap-0.5 px-0.5 cursor-pointer ${item.active ? 'text-accent' : 'text-ink-3'}`}
            onClick={() => onNavigate(item.id)}
            aria-current={item.active ? 'page' : undefined}
          >
            <span className="relative flex items-center justify-center w-12 h-8">
              {item.active && (
                <motion.span
                  layoutId="bottom-bar-pill"
                  className="absolute inset-0 rounded-full bg-accent/15"
                  transition={{ type: 'spring', stiffness: 480, damping: 34 }}
                />
              )}
              <item.icon size={22} strokeWidth={item.active ? 2.4 : 2} className="relative" />
            </span>
            <span className="text-xs font-medium leading-none truncate max-w-full">{item.label}</span>
          </button>
        ))}
      </div>
    </nav>
  );
};

/* Selector Análisis / Peso / Salud bajo la pestaña Progreso (solo móvil) */
export const ProgressTabs = ({ onNavigate, currentView }) => {
  if (!PROGRESS_VIEWS.includes(currentView)) return null;
  return (
    <div className="md:hidden px-4 pt-4">
      <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-surface border border-line" role="tablist">
        {[
          { id: 'stats', label: 'Análisis' },
          { id: 'weight', label: 'Peso' },
          { id: 'health', label: 'Salud' },
        ].map((tab) => (
          <button
            key={tab.id}
            role="tab"
            aria-selected={currentView === tab.id}
            onClick={() => onNavigate(tab.id)}
            className={`h-10 rounded-lg text-sm font-medium transition-colors cursor-pointer ${currentView === tab.id ? 'bg-surface-3 text-white' : 'text-ink-2'}`}
          >
            {tab.label}
          </button>
        ))}
      </div>
    </div>
  );
};

/* Abre el diálogo de cierre de sesión (la confirmación y el borrado de datos locales viven allí) */
export const LogoutButton = ({ onLogout, className = '' }) => (
  <button
    type="button"
    onClick={onLogout}
    className={`w-full h-12 rounded-xl bg-surface border border-line text-ink-2 text-sm font-medium flex items-center justify-center gap-2 cursor-pointer ${className}`}
  >
    <LogOut size={16} /> Cerrar sesión
  </button>
);
