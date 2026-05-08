import React from 'react';
import { Layout, List, PieChart, Download, Power, ClipboardList, User, Scale } from 'lucide-react';

export const Navbar = ({ onNavigate, currentView, onLogout }) => (
  <nav className="flex justify-between items-center px-6 py-4 md:py-6 sticky top-0 z-[100] bg-background/80 backdrop-blur-xl border-b border-white/5" role="navigation" aria-label="Navegación principal">
    <div 
      className="flex items-center gap-3 cursor-pointer group" 
      onClick={() => onNavigate('dashboard')}
      role="button"
      tabIndex="0"
      onKeyDown={(e) => e.key === 'Enter' && onNavigate('dashboard')}
    >
      <div className="relative flex items-center justify-center w-9 h-9 rounded-xl bg-accent/5 group-hover:bg-accent/20 transition-all duration-500 shadow-[0_0_20px_rgba(var(--accent-rgb),0.15)] overflow-hidden p-1.5 border border-accent/20">
        <img src="/zenithfit-logo.png" alt="Zenith" className="w-full h-full object-contain" style={{ filter: 'drop-shadow(0 0 5px rgba(0,238,255,0.5))' }} />
      </div>
      <span className="font-display font-black tracking-tighter text-xl uppercase italic">ZENITH</span>
    </div>
    
    {/* Navegación Escritorio */}
    <div className="hidden md:flex gap-2 items-center text-white/40">
      {[
        { id: 'dashboard', label: 'Panel', icon: Layout },
        { id: 'profile', label: 'Perfil', icon: User },
        { id: 'weight', label: 'Peso', icon: Scale },
        { id: 'routines', label: 'Rutinas', icon: ClipboardList },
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

export const BottomBar = ({ onNavigate, currentView }) => (
    <div className="md:hidden fixed bottom-0 left-0 right-0 z-[150] bg-black/80 backdrop-blur-2xl border-t border-white/5 px-4 pb-8 pt-4 flex justify-start items-center shadow-[0_-20px_50px_rgba(0,0,0,0.5)] overflow-x-auto gap-2 hide-scrollbar">
      {[
        { id: 'dashboard', label: 'INICIO', icon: Layout },
        { id: 'profile', label: 'PERFIL', icon: User },
        { id: 'weight', label: 'PESO', icon: Scale },
        { id: 'routines', label: 'RUTINAS', icon: ClipboardList },
        { id: 'history', label: 'HISTORIAL', icon: List },
        { id: 'stats', label: 'MÉTRICAS', icon: PieChart },
        { id: 'export', label: 'DATA', icon: Download },
      ].map((item) => (
        <button 
          key={item.id}
          className={`flex flex-col items-center gap-1.5 transition-all active:scale-90 min-w-[65px] px-1 ${currentView === item.id ? 'text-accent' : 'text-white/20'}`} 
          onClick={() => onNavigate(item.id)}
        >
          <item.icon size={20} strokeWidth={currentView === item.id ? 2.5 : 2} /> 
          <span className="text-[0.45rem] font-black tracking-widest leading-none">{item.label}</span>
        </button>
      ))}
      <div className="min-w-[20px] h-4" aria-hidden="true"></div> {/* Espaciador final para el scroll */}
    </div>
);
