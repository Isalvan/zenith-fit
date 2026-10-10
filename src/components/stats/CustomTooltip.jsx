import React from 'react';

const CustomTooltip = ({ active, payload, label }) => {
  if (active && payload && payload.length) {
    return (
      <div className="bg-background/95 border border-line backdrop-blur-xl p-4 rounded-xl shadow-2xl">
        <p className="text-xs font-semibold text-ink-2 mb-1 ">{label}</p>
        <div className="flex flex-col gap-1">
          {payload.map((p, i) => (
            <div key={i} className="flex items-center gap-2">
              <div className="w-2 h-2 rounded-full" style={{ backgroundColor: p.color || p.fill }} />
              <span className="text-sm font-bold text-white">
                {p.value.toLocaleString()} 
                <span className="text-xs opacity-40 ml-1 ">{p.name}</span>
              </span>
            </div>
          ))}
        </div>
      </div>
    );
  }
  return null;
};

export default CustomTooltip;
