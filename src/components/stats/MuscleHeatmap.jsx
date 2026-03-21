import React from 'react';

const MuscleHeatmap = ({ data, maxVolume }) => {
  const getIntensity = (muscle) => {
    const vol = data[muscle] || 0;
    if (vol === 0) return 0;
    return 0.15 + (vol / maxVolume) * 0.85; // Mínimo de brillo si hay algo de volumen
  };

  const getColor = (muscle) => {
    const intensity = getIntensity(muscle);
    if (intensity === 0) return 'rgba(255,255,255,0.05)';
    return `rgba(0, 238, 255, ${intensity})`;
  };

  const getGlow = (muscle) => {
      const intensity = getIntensity(muscle);
      if (intensity < 0.4) return 'none';
      return `drop-shadow(0 0 ${intensity * 12}px rgba(0,238,255,${intensity * 0.8}))`;
  }

  return (
    <div className="flex justify-around items-center w-full h-full px-2 py-4">
      {/* FRONT */}
      <div className="flex flex-col items-center w-1/2">
        <span className="text-[0.55rem] font-black text-white/30 uppercase tracking-widest mb-6">Frontal</span>
        <svg viewBox="0 0 100 200" className="w-28 md:w-36 h-auto transition-all duration-500">
          <g transform="translate(25, 20)">
            {/* Cabeza */}
            <circle cx="25" cy="10" r="14" fill="rgba(255,255,255,0.03)" />
            {/* Hombros */}
            <path d="M -2 32 Q 25 24 52 32 L 44 48 L 6 48 Z" fill={getColor('HOMBROS')} style={{ filter: getGlow('HOMBROS'), transition: 'fill 0.5s' }} />
            {/* Pecho */}
            <path d="M 6 50 L 44 50 L 38 75 L 12 75 Z" fill={getColor('PECHO')} style={{ filter: getGlow('PECHO'), transition: 'fill 0.5s' }} />
            {/* Core */}
            <path d="M 12 77 L 38 77 L 33 108 L 17 108 Z" fill={getColor('CORE')} style={{ filter: getGlow('CORE'), transition: 'fill 0.5s' }} />
            {/* Brazos (Bíceps) */}
            <rect x="-8" y="38" width="12" height="45" rx="6" fill={getColor('BRAZOS')} style={{ filter: getGlow('BRAZOS'), transition: 'fill 0.5s' }} />
            <rect x="46" y="38" width="12" height="45" rx="6" fill={getColor('BRAZOS')} style={{ filter: getGlow('BRAZOS'), transition: 'fill 0.5s' }} />
            {/* Piernas (Cuádriceps) */}
            <rect x="14" y="112" width="10" height="55" rx="5" fill={getColor('PIERNAS')} style={{ filter: getGlow('PIERNAS'), transition: 'fill 0.5s' }} />
            <rect x="26" y="112" width="10" height="55" rx="5" fill={getColor('PIERNAS')} style={{ filter: getGlow('PIERNAS'), transition: 'fill 0.5s' }} />
          </g>
        </svg>
      </div>

      {/* BACK */}
      <div className="flex flex-col items-center w-1/2 border-l border-white/5">
        <span className="text-[0.55rem] font-black text-white/30 uppercase tracking-widest mb-6">Dorsal</span>
        <svg viewBox="0 0 100 200" className="w-28 md:w-36 h-auto transition-all duration-500">
          <g transform="translate(25, 20)">
            {/* Cabeza */}
            <circle cx="25" cy="10" r="14" fill="rgba(255,255,255,0.03)" />
            {/* Hombros (Trapecios) */}
            <path d="M -2 32 Q 25 24 52 32 L 44 48 L 6 48 Z" fill={getColor('HOMBROS')} style={{ filter: getGlow('HOMBROS'), transition: 'fill 0.5s' }} />
            {/* Espalda (Dorsales y Lumbar) */}
            <path d="M 6 50 L 44 50 L 33 108 L 17 108 Z" fill={getColor('ESPALDA')} style={{ filter: getGlow('ESPALDA'), transition: 'fill 0.5s' }} />
            {/* Brazos (Tríceps) */}
            <rect x="-8" y="38" width="12" height="45" rx="6" fill={getColor('BRAZOS')} style={{ filter: getGlow('BRAZOS'), transition: 'fill 0.5s' }} />
            <rect x="46" y="38" width="12" height="45" rx="6" fill={getColor('BRAZOS')} style={{ filter: getGlow('BRAZOS'), transition: 'fill 0.5s' }} />
            {/* Piernas (Femorales/Gemelos) */}
            <rect x="14" y="112" width="10" height="55" rx="5" fill={getColor('PIERNAS')} style={{ filter: getGlow('PIERNAS'), transition: 'fill 0.5s' }} />
            <rect x="26" y="112" width="10" height="55" rx="5" fill={getColor('PIERNAS')} style={{ filter: getGlow('PIERNAS'), transition: 'fill 0.5s' }} />
          </g>
        </svg>
      </div>
    </div>
  );
};

export default MuscleHeatmap;
