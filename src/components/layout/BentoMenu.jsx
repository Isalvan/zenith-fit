import React, { useState, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';

export const BentoMenu = () => {
  const [isOpen, setIsOpen] = useState(false);
  const [isMobileOpen, setIsMobileOpen] = useState(false);
  const desktopMenuRef = useRef(null);
  const mobileMenuRef = useRef(null);

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (desktopMenuRef.current && !desktopMenuRef.current.contains(event.target)) {
        setIsOpen(false);
      }
      if (mobileMenuRef.current && !mobileMenuRef.current.contains(event.target)) {
        setIsMobileOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const AppsGrid = () => (
    <>
      <a href="https://aether-hub-1234.web.app" className="flex flex-col items-center gap-2 p-3 rounded-2xl hover:bg-white/5 transition-colors group">
        <div className="w-12 h-12 rounded-xl bg-white/5 border border-white/5 flex items-center justify-center group-hover:scale-110 transition-transform">
          <img src="/aether.png" alt="Aether" className="w-8 h-8 object-contain bg-[#ffffff] rounded-full p-[2px] shadow-sm" />
        </div>
        <span className="text-[0.55rem] font-black tracking-widest text-white/60 uppercase">Aether</span>
      </a>
      <a href="https://flowt-63536.web.app" className="flex flex-col items-center gap-2 p-3 rounded-2xl hover:bg-white/5 transition-colors group">
        <div className="w-12 h-12 rounded-xl bg-white/5 border border-white/5 flex items-center justify-center group-hover:scale-110 transition-transform">
          <img src="/flowt-logo.png" alt="Flowt" className="w-8 h-8 object-contain" />
        </div>
        <span className="text-[0.55rem] font-black tracking-widest text-white/60 uppercase">Flowt</span>
      </a>
      <a href="https://zenithfit-gym.web.app" className="flex flex-col items-center gap-2 p-3 rounded-2xl bg-accent/10 border border-accent/20 shadow-[0_0_15px_rgba(var(--accent-rgb),0.1)] transition-colors group">
        <div className="w-12 h-12 rounded-xl bg-accent/20 flex items-center justify-center group-hover:scale-110 transition-transform">
          <img src="/zenithfit-logo.png" alt="Zenith" className="w-8 h-8 object-contain" style={{ filter: 'drop-shadow(0 0 5px rgba(0,238,255,0.5))' }} />
        </div>
        <span className="text-[0.55rem] font-black tracking-widest text-accent uppercase">Zenith</span>
      </a>
    </>
  );

  return (
    <>
      {/* --- DESKTOP VERSION --- */}
      <div className="hidden md:block relative" ref={desktopMenuRef}>
        <button
          onClick={() => setIsOpen(!isOpen)}
          className="p-2 rounded-xl border border-transparent hover:bg-white/5 hover:border-white/10 transition-all cursor-pointer flex items-center justify-center"
          title="Aplicaciones Aether"
        >
          <img src="/aether.png" alt="Aether Hub" className="w-6 h-6 object-contain bg-[#ffffff] rounded-full p-[2px] shadow-sm" />
        </button>

        {isOpen && (
          <div className="absolute top-14 right-0 w-72 p-4 rounded-3xl bg-background/95 backdrop-blur-xl border border-white/10 shadow-[0_10px_40px_rgba(0,0,0,0.8)] z-50 animate-in fade-in zoom-in-95 duration-200">
            <div className="text-[0.65rem] font-black uppercase tracking-[0.2em] text-white/30 mb-4 px-2 italic font-display">Aether Hub</div>
            <div className="grid grid-cols-3 gap-3">
              <AppsGrid />
            </div>
          </div>
        )}
      </div>

      {/* --- MOBILE VERSION (FAB) --- */}
      {typeof document !== 'undefined' && createPortal(
        <div className="md:hidden fixed bottom-28 right-6 z-[200]" ref={mobileMenuRef}>
          {isMobileOpen && (
            <div className="absolute bottom-16 right-0 w-[85vw] max-w-sm p-4 rounded-3xl bg-background/98 backdrop-blur-xl border border-white/10 shadow-[0_10px_40px_rgba(0,0,0,0.8)] z-50 animate-in fade-in slide-in-from-bottom-4 duration-200 origin-bottom-right mb-2">
              <div className="text-[0.65rem] font-black uppercase tracking-[0.2em] text-white/30 mb-4 px-2 italic font-display">Aether Hub</div>
              <div className="grid grid-cols-3 gap-3">
                <AppsGrid />
              </div>
            </div>
          )}
          
          <button
            onClick={() => setIsMobileOpen(!isMobileOpen)}
            className="w-14 h-14 rounded-full bg-white border border-white/10 flex items-center justify-center transition-all cursor-pointer hover:scale-105 active:scale-95 shadow-[0_8px_30px_rgba(255,255,255,0.15)]"
            title="Aplicaciones Aether"
          >
            <img src="/aether.png" alt="Aether Hub" className="w-8 h-8 object-contain rounded-full p-[2px] bg-[#ffffff] shadow-sm" />
          </button>
        </div>,
        document.body
      )}
    </>
  );
};
