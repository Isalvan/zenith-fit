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
        <div className="bg-background/95 border border-line backdrop-blur-xl p-4 rounded-xl shadow-2xl min-w-[160px]">
            <p className="text-xs font-semibold text-ink-2 mb-3 ">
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
                                <span className="text-xs font-semibold text-ink-2 ">
                                    {label}
                                </span>
                            </div>
                            <span className="text-sm font-bold text-white">
                                {p.value.toFixed(1)}
                                <span className="text-xs text-ink-2 ml-1">kg</span>
                            </span>
                        </div>
                    );
                })}
                {data.note && (
                    <p className="text-xs text-ink-2 mt-2 pt-2 border-t border-line">
                        "{data.note}"
                    </p>
                )}
            </div>
        </div>
    );
};

export default WeightTooltip;
