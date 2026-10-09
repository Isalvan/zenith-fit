import React from 'react';
import { Layout, List, PieChart, Download, Power, ClipboardList, User, Scale } from 'lucide-react';
import { BentoMenu } from './BentoMenu';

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
      
      <BentoMenu />

      <button 
        className="p-3 rounded-xl border border-transparent text-red-500/40 hover:text-red-500 hover:bg-red-500/10 hover:border-red-500/20 transition-all cursor-pointer" 
        onClick={onLogout}
        title="Cerrar sesión"
      >
        <Power size={18} />
      </button>
    </div>

    {/* Logout en móvil (esquina superior) */}
    <div className="md:hidden flex items-center justify-end">
      <button 
          className="p-2 text-white/20 active:text-red-500 transition-colors cursor-pointer"
          onClick={onLogout}
          title="Cerrar sesión"
      >
          <Power size={20} />
      </button>
    </div>
  </nav>
);

export const BottomBar = ({ onNavigate, currentView }) => (
    <div className="md:hidden fixed bottom-6 left-4 right-4 z-[150]">
      <div className="relative bg-black/80 backdrop-blur-2xl border border-white/10 rounded-[2rem] flex justify-around items-center h-16 shadow-[0_10px_40px_rgba(0,0,0,0.5)] overflow-hidden px-2">
        {[
          { id: 'dashboard', label: 'INICIO', icon: Layout },
          { id: 'weight', label: 'PESO', icon: Scale },
          { id: 'routines', label: 'RUTINAS', icon: ClipboardList },
          { id: 'history', label: 'HISTORIAL', icon: List },
          { id: 'profile', label: 'PERFIL', icon: User },
        ].map((item) => (
          <button 
            key={item.id}
            className={`flex-1 h-full flex flex-col items-center justify-center gap-1.5 cursor-pointer transition-colors ${currentView === item.id ? 'text-accent' : 'text-white/40 hover:text-white/70'}`}
            onClick={() => onNavigate(item.id)}
          >
            <div className="relative">
              <item.icon size={20} strokeWidth={currentView === item.id ? 2.5 : 2} className={`transition-transform duration-300 ${currentView === item.id ? 'scale-110' : ''}`} />
            </div>
            <span className="text-[0.55rem] font-black tracking-widest leading-none uppercase">{item.label}</span>
          </button>
        ))}
      </div>
    </div>
);
