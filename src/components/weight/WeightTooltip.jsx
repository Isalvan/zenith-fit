import React from 'react';

const formatDate = (dateObj) => {
    if (!dateObj) return '';
    const months = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
    return `${dateObj.getDate()} ${months[dateObj.getMonth()]} ${dateObj.getFullYear()}`;
};

const WeightTooltip = ({ active, payload }) => {
    if (!active || !payload?.length) return null;
    const data = payload[0]?.payload;
    if (!data) return null;

    return (
        <div className="bg-background/95 border border-white/10 backdrop-blur-xl p-4 rounded-xl shadow-2xl min-w-[160px]">
            <p className="text-[0.6rem] font-black text-white/40 mb-3 tracking-widest uppercase">
                {formatDate(data.dateObj)}
                {data.count > 1 && (
                    <span className="ml-2 text-accent/70">· {data.count} reg.</span>
                )}
            </p>
            <div className="flex flex-col gap-1.5">
                {payload.map((p, i) => {
                    if (p.value == null) return null;
                    const label = p.name === 'trend' ? 'Tendencia' : 'Peso';
                    return (
                        <div key={i} className="flex items-center justify-between gap-3">
                            <div className="flex items-center gap-2">
                                <div
                                    className="w-2 h-2 rounded-full"
                                    style={{ backgroundColor: p.color || p.stroke }}
                                />
                                <span className="text-[0.6rem] font-black text-white/40 uppercase tracking-widest">
                                    {label}
                                </span>
                            </div>
                            <span className="text-sm font-bold text-white">
                                {p.value.toFixed(1)}
                                <span className="text-[0.55rem] text-white/30 ml-1">kg</span>
                            </span>
                        </div>
                    );
                })}
                {data.note && (
                    <p className="text-[0.6rem] text-white/40 italic mt-2 pt-2 border-t border-white/5">
                        "{data.note}"
                    </p>
                )}
            </div>
        </div>
    );
};

export default WeightTooltip;
