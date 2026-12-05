import { hubUrl } from '../../data/source';
import React from 'react';

export const BentoMenu = () => (
  <a
    href={hubUrl()}
    className="p-2 rounded-lg hover:bg-white/5 transition-colors cursor-pointer flex items-center justify-center"
    title="Ir a Aether Hub"
    aria-label="Ir a Aether Hub"
  >
    <img src="/aether.png" alt="" className="w-6 h-6 object-contain bg-white rounded-full p-[2px]" />
  </a>
);
