import React, { useState, useRef, useEffect } from 'react';

export const BentoMenu = () => {
  const [isOpen, setIsOpen] = useState(false);
  const menuRef = useRef(null);

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (menuRef.current && !menuRef.current.contains(event.target)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  return (
    <div className="relative" ref={menuRef}>
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="p-2 rounded-xl border border-transparent hover:bg-white/5 hover:border-white/10 transition-all cursor-pointer flex items-center justify-center"
        title="Aplicaciones Aether"
      >
        <img src="http://localhost:5173/img/aether.png" alt="Aether Hub" className="w-6 h-6 object-contain bg-[#ffffff] rounded-full p-[2px] shadow-sm" />
      </button>

      {isOpen && (
        <div className="absolute top-14 right-0 w-72 p-4 rounded-3xl bg-background/95 backdrop-blur-xl border border-white/10 shadow-[0_10px_40px_rgba(0,0,0,0.8)] z-50 animate-in fade-in zoom-in-95 duration-200">
          <div className="text-[0.65rem] font-black uppercase tracking-[0.2em] text-white/30 mb-4 px-2 italic font-display">Aether Hub</div>
          <div className="grid grid-cols-3 gap-3">
            <a href="http://localhost:5173" className="flex flex-col items-center gap-2 p-3 rounded-2xl hover:bg-white/5 transition-colors group">
              <div className="w-12 h-12 rounded-xl bg-white/5 border border-white/5 flex items-center justify-center group-hover:scale-110 transition-transform">
                <img src="http://localhost:5173/img/aether.png" alt="Aether" className="w-8 h-8 object-contain bg-[#ffffff] rounded-full p-[2px] shadow-sm" />
              </div>
              <span className="text-[0.55rem] font-black tracking-widest text-white/60 uppercase">Aether</span>
            </a>
            <a href="http://localhost:5174" className="flex flex-col items-center gap-2 p-3 rounded-2xl hover:bg-white/5 transition-colors group">
              <div className="w-12 h-12 rounded-xl bg-white/5 border border-white/5 flex items-center justify-center group-hover:scale-110 transition-transform">
                <img src="http://localhost:5174/flowt-logo.png" alt="Flowt" className="w-8 h-8 object-contain" />
              </div>
              <span className="text-[0.55rem] font-black tracking-widest text-white/60 uppercase">Flowt</span>
            </a>
            <a href="http://localhost:5175" className="flex flex-col items-center gap-2 p-3 rounded-2xl bg-accent/10 border border-accent/20 shadow-[0_0_15px_rgba(var(--accent-rgb),0.1)] transition-colors group">
              <div className="w-12 h-12 rounded-xl bg-accent/20 flex items-center justify-center group-hover:scale-110 transition-transform">
                <img src="/zenithfit-logo.png" alt="Zenith" className="w-8 h-8 object-contain" style={{ filter: 'drop-shadow(0 0 5px rgba(0,238,255,0.5))' }} />
              </div>
              <span className="text-[0.55rem] font-black tracking-widest text-accent uppercase">Zenith</span>
            </a>
          </div>
        </div>
      )}
    </div>
  );
};
