import React, { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { Scale, TrendingUp, TrendingDown, ChevronRight, Plus } from 'lucide-react';
import { Area, AreaChart, ResponsiveContainer } from 'recharts';
import { Card } from '../ui/Card';
import { useWeightLog, filterByRange } from '../../hooks/useWeightLog';
import LogWeightModal from './LogWeightModal';

const PROMPT_THRESHOLD_DAYS = 5;

const DashboardWeightCard = ({ onNavigate }) => {
    const {
        loading,
        entries,
        latest,
        previous,
        deltaSinceLast,
        daysSinceLast,
        upsertEntry,
    } = useWeightLog();
    const [modalOpen, setModalOpen] = useState(false);
    const onLog = () => setModalOpen(true);

    const sparkData = useMemo(() => {
        const last30 = filterByRange(entries, '1m');
        return last30.map((e) => ({ weight: e.weight, ts: e.dateObj.getTime() }));
    }, [entries]);

    if (loading) return null;

    const shouldPrompt =
        !latest || (daysSinceLast != null && daysSinceLast >= PROMPT_THRESHOLD_DAYS);

    /* ─── Empty state: no entries ever ────────────────────────────────── */
    if (!latest) {
        return (
            <>
                <Card
                    onClick={onLog}
                    className="p-6 md:p-8 rounded-3xl md:rounded-[2.5rem] border-accent/20 bg-accent/[0.04] cursor-pointer hover:bg-accent/[0.07] transition-all group"
                >
                    <div className="flex items-center justify-between mb-4">
                        <div className="flex items-center gap-3">
                            <div className="p-2.5 bg-accent/10 rounded-xl text-accent">
                                <Scale size={18} />
                            </div>
                            <h2 className="text-xs md:text-sm font-black text-white/60 tracking-[0.3em] uppercase">
                                Peso
                            </h2>
                        </div>
                        <Plus size={16} className="text-accent" />
                    </div>
                    <p className="text-sm md:text-base font-display font-black italic text-white/60 leading-tight uppercase tracking-tight">
                        Empieza a registrar tu peso
                    </p>
                    <p className="text-[0.6rem] md:text-xs font-bold text-accent uppercase tracking-widest mt-2">
                        Toca para crear primer registro
                    </p>
                </Card>
                <LogWeightModal
                    isOpen={modalOpen}
                    onClose={() => setModalOpen(false)}
                    onSave={upsertEntry}
                    lastEntry={latest}
                />
            </>
        );
    }

    const deltaDirection = deltaSinceLast == null ? 0 : Math.sign(deltaSinceLast);
    const DeltaIcon =
        deltaDirection === 0 ? null : deltaDirection > 0 ? TrendingUp : TrendingDown;

    return (
        <Card className="p-6 md:p-8 rounded-3xl md:rounded-[2.5rem] border-white/5 bg-white/[0.01]">
            <div className="flex items-center justify-between mb-5">
                <div className="flex items-center gap-3">
                    <div className="p-2 bg-accent/10 rounded-xl text-accent">
                        <Scale size={16} />
                    </div>
                    <h2 className="text-xs md:text-sm font-black text-white/30 tracking-[0.3em] uppercase">
                        Peso
                    </h2>
                </div>
                <button
                    onClick={onNavigate}
                    className="text-white/30 hover:text-accent transition-colors flex items-center gap-1 text-[0.6rem] font-black uppercase tracking-widest"
                    aria-label="Ver registro completo"
                >
                    Ver más
                    <ChevronRight size={12} />
                </button>
            </div>

            <div className="flex items-end justify-between gap-4 mb-4">
                <div>
                    <p className="text-4xl md:text-5xl font-display font-black italic leading-none bg-zenith-gradient bg-clip-text text-transparent">
                        {latest.weight.toFixed(1)}
                        <span className="text-base md:text-lg font-sans text-white/20 not-italic ml-1">
                            kg
                        </span>
                    </p>
                    <p className="text-[0.55rem] md:text-[0.6rem] font-black text-white/30 uppercase tracking-widest mt-2">
                        hace {daysSinceLast} {daysSinceLast === 1 ? 'día' : 'días'}
                    </p>
                </div>
                {DeltaIcon && previous && (
                    <div
                        className={`flex items-center gap-1 ${
                            deltaDirection > 0 ? 'text-orange-400' : 'text-emerald-400'
                        }`}
                    >
                        <DeltaIcon size={14} />
                        <span className="text-sm font-display font-black italic">
                            {deltaSinceLast > 0 ? '+' : ''}
                            {deltaSinceLast.toFixed(1)}
                        </span>
                    </div>
                )}
            </div>

            {sparkData.length >= 2 && (
                <div className="h-16 -mx-2 mb-3">
                    <ResponsiveContainer width="100%" height="100%" minWidth={1} minHeight={1}>
                        <AreaChart data={sparkData} margin={{ top: 4, right: 4, left: 4, bottom: 4 }}>
                            <defs>
                                <linearGradient id="sparkGrad" x1="0" y1="0" x2="0" y2="1">
                                    <stop offset="0%" stopColor="#00EEFF" stopOpacity={0.3} />
                                    <stop offset="100%" stopColor="#00EEFF" stopOpacity={0} />
                                </linearGradient>
                            </defs>
                            <Area
                                type="monotone"
                                dataKey="weight"
                                stroke="#00EEFF"
                                strokeWidth={2}
                                fill="url(#sparkGrad)"
                                isAnimationActive={false}
                                dot={false}
                            />
                        </AreaChart>
                    </ResponsiveContainer>
                </div>
            )}

            {shouldPrompt && (
                <motion.button
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    onClick={onLog}
                    className="w-full mt-2 py-3 rounded-xl bg-accent/10 border border-accent/20 text-accent text-[0.6rem] font-black uppercase tracking-widest hover:bg-accent/20 transition-all flex items-center justify-center gap-2"
                >
                    <Plus size={12} />
                    Pesarme hoy
                </motion.button>
            )}

            <LogWeightModal
                isOpen={modalOpen}
                onClose={() => setModalOpen(false)}
                onSave={upsertEntry}
                lastEntry={latest}
            />
        </Card>
    );
};

export default DashboardWeightCard;
