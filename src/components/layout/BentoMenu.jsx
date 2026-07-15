import React from 'react';
import { createPortal } from 'react-dom';

export const BentoMenu = () => {
  return (
    <>
      {/* --- DESKTOP VERSION --- */}
      <div className="hidden md:block relative">
        <a
          href="https://aether-hub-1234.web.app"
          className="p-2 rounded-xl border border-transparent hover:bg-white/5 hover:border-white/10 transition-all cursor-pointer flex items-center justify-center"
          title="Ir a Aether Hub"
        >
          <img src="/aether.png" alt="Aether Hub" className="w-6 h-6 object-contain bg-[#ffffff] rounded-full p-[2px] shadow-sm" />
        </a>
      </div>

      {/* --- MOBILE VERSION (FAB) --- */}
      {typeof document !== 'undefined' && createPortal(
        <div className="md:hidden fixed bottom-28 right-6 z-[200]">
          <a
            href="https://aether-hub-1234.web.app"
            className="w-14 h-14 rounded-full bg-white border border-white/10 flex items-center justify-center transition-all cursor-pointer hover:scale-105 active:scale-95 shadow-[0_8px_30px_rgba(255,255,255,0.15)] block"
            title="Ir a Aether Hub"
          >
            <img src="/aether.png" alt="Aether Hub" className="w-8 h-8 object-contain rounded-full p-[2px] bg-[#ffffff] shadow-sm" />
          </a>
        </div>,
        document.body
      )}
    </>
  );
};
