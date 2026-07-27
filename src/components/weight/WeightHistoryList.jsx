import React, { useState, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Trash2, Edit3, TrendingUp, TrendingDown, Minus, ChevronDown } from 'lucide-react';
import DeleteConfirmOverlay from '../history/DeleteConfirmOverlay';

const formatDate = (dateObj) => {
    const months = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
    const days = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
    return `${days[dateObj.getDay()]} ${dateObj.getDate()} ${months[dateObj.getMonth()]} ${dateObj.getFullYear()}`;
};

const DeltaPill = ({ delta }) => {
    if (delta == null || delta === 0) {
        return (
            <div className="flex items-center gap-1 text-white/30">
                <Minus size={11} />
                <span className="text-[0.6rem] font-black uppercase tracking-widest">—</span>
            </div>
        );
    }
    const isUp = delta > 0;
    const Icon = isUp ? TrendingUp : TrendingDown;
    return (
        <div className={`flex items-center gap-1 ${isUp ? 'text-orange-400' : 'text-emerald-400'}`}>
            <Icon size={11} />
            <span className="text-[0.65rem] font-black tracking-widest">
                {isUp ? '+' : ''}{delta.toFixed(1)} kg
            </span>
        </div>
    );
};

const INITIAL_LIMIT = 8;

const WeightHistoryList = ({ entries, onEdit, onDelete }) => {
    const [deleteConfirm, setDeleteConfirm] = useState(null);
    const [limit, setLimit] = useState(INITIAL_LIMIT);

    const sorted = useMemo(
        () => [...entries].sort((a, b) => b.dateObj - a.dateObj),
        [entries]
    );

    const visible = sorted.slice(0, limit);
    const hasMore = sorted.length > limit;

    const getDelta = (entry, idx) => {
        const previousChrono = sorted[idx + 1];
        if (!previousChrono) return null;
        return Number((entry.weight - previousChrono.weight).toFixed(1));
    };

    if (!entries.length) return null;

    return (
        <div className="space-y-3">
            <AnimatePresence initial={false}>
                {visible.map((entry, idx) => {
                    const delta = getDelta(entry, idx);
                    const isConfirming = deleteConfirm === entry.id;
                    return (
                        <motion.div
                            key={entry.id}
                            initial={{ opacity: 0, y: 6 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0, x: -20, transition: { duration: 0.2 } }}
                            className="relative"
                        >
                            <div className="flex items-stretch gap-3 p-4 md:p-5 rounded-2xl bg-white/[0.02] border border-white/5 hover:border-white/10 transition-colors">
                                <div className="flex-1 min-w-0 flex flex-col md:flex-row md:items-center gap-2 md:gap-6">
                                    <div className="flex-1 min-w-0">
                                        <p className="text-[0.6rem] font-black text-white/40 uppercase tracking-widest mb-1">
                                            {formatDate(entry.dateObj)}
                                            {entry.time && (
                                                <span className="ml-2 text-white/25">· {entry.time}</span>
                                            )}
                                        </p>
                                        {entry.note && (
                                            <p className="text-xs text-white/40 italic truncate">
                                                "{entry.note}"
                                            </p>
                                        )}
                                    </div>
                                    <div className="flex items-center gap-4 md:gap-6">
                                        <div>
                                            <p className="text-2xl md:text-3xl font-display font-black italic leading-none">
                                                {entry.weight.toFixed(1)}
                                                <span className="text-xs font-sans text-white/20 not-italic ml-1">kg</span>
                                            </p>
                                        </div>
                                        <DeltaPill delta={delta} />
                                    </div>
                                </div>

                                <div className="flex items-center gap-1.5 flex-shrink-0">
                                    <button
                                        onClick={() => onEdit(entry)}
                                        className="p-3 text-white/30 hover:text-accent hover:bg-accent/10 rounded-xl transition-all active:scale-95"
                                        aria-label="Editar registro"
                                    >
                                        <Edit3 size={16} />
                                    </button>
                                    <button
                                        onClick={() => setDeleteConfirm(entry.id)}
                                        className="p-3 text-red-500/40 hover:text-red-500 hover:bg-red-500/10 rounded-xl transition-all active:scale-95"
                                        aria-label="Eliminar registro"
                                    >
                                        <Trash2 size={16} />
                                    </button>
                                </div>
                            </div>

                            <AnimatePresence>
                                <DeleteConfirmOverlay
                                    isVisible={isConfirming}
                                    onConfirm={async () => {
                                        await onDelete(entry.id);
                                        setDeleteConfirm(null);
                                    }}
                                    onCancel={() => setDeleteConfirm(null)}
                                />
                            </AnimatePresence>
                        </motion.div>
                    );
                })}
            </AnimatePresence>

            {hasMore && (
                <button
                    onClick={() => setLimit((l) => l + INITIAL_LIMIT)}
                    className="w-full py-4 rounded-2xl bg-white/[0.02] border border-white/5 hover:border-accent/20 hover:text-accent text-white/40 text-[0.65rem] font-black uppercase tracking-widest transition-all flex items-center justify-center gap-2"
                >
                    <ChevronDown size={14} />
                    Mostrar {Math.min(INITIAL_LIMIT, sorted.length - limit)} más
                </button>
            )}
        </div>
    );
};

export default WeightHistoryList;
