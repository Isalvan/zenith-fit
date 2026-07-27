import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Minus, Plus, Calendar, Clock, StickyNote, Save, X, RotateCcw } from 'lucide-react';
import { Card } from '../ui/Card';
import { Button } from '../ui/Button';
import { useToast } from '../ui/Toast';
import { toDateId } from '../../hooks/useWeightLog';

const Stepper = ({ value, onChange }) => {
    const adjust = (delta) => {
        const next = Math.max(0, Number((value + delta).toFixed(1)));
        onChange(next);
    };

    return (
        <div className="flex items-center justify-center gap-4 md:gap-6 py-4">
            <button
                type="button"
                onClick={() => adjust(-0.1)}
                onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
                className="w-14 h-14 md:w-16 md:h-16 rounded-2xl bg-white/5 border border-white/10 flex items-center justify-center text-white/60 active:scale-90 active:bg-accent/20 active:text-accent transition-all"
                aria-label="Bajar 0.1"
            >
                <Minus size={22} />
            </button>

            <div className="flex flex-col items-center min-w-[180px]">
                <input
                    type="number"
                    inputMode="decimal"
                    step="0.1"
                    value={value}
                    onChange={(e) => {
                        const v = parseFloat(e.target.value);
                        onChange(isNaN(v) ? 0 : v);
                    }}
                    className="w-full text-center bg-transparent text-6xl md:text-7xl font-display font-black italic bg-zenith-gradient bg-clip-text text-transparent leading-none outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                    aria-label="Peso en kg"
                />
                <span className="text-[0.6rem] font-black text-white/30 uppercase tracking-[0.3em] mt-2">
                    kilogramos
                </span>
            </div>

            <button
                type="button"
                onClick={() => adjust(0.1)}
                className="w-14 h-14 md:w-16 md:h-16 rounded-2xl bg-white/5 border border-white/10 flex items-center justify-center text-white/60 active:scale-90 active:bg-accent/20 active:text-accent transition-all"
                aria-label="Subir 0.1"
            >
                <Plus size={22} />
            </button>
        </div>
    );
};

const LogWeightModal = ({
    isOpen,
    onClose,
    onSave,
    lastEntry = null,
    editingEntry = null,
}) => {
    const toast = useToast();
    const [weight, setWeight] = useState(75.0);
    const [date, setDate] = useState(toDateId(new Date()));
    const [time, setTime] = useState('');
    const [note, setNote] = useState('');
    const [isSaving, setIsSaving] = useState(false);

    useEffect(() => {
        if (!isOpen) return;
        if (editingEntry) {
            setWeight(editingEntry.weight);
            setDate(editingEntry.date);
            setTime(editingEntry.time || '');
            setNote(editingEntry.note || '');
        } else {
            setWeight(lastEntry?.weight ?? 75.0);
            setDate(toDateId(new Date()));
            setTime('');
            setNote('');
        }
    }, [isOpen, editingEntry, lastEntry]);

    const handleSave = async () => {
        if (!weight || weight <= 0) {
            toast('Introduce un peso válido', 'warning');
            return;
        }
        setIsSaving(true);
        try {
            await onSave({ date, weight, note, time });
            toast(editingEntry ? 'Registro actualizado' : 'Peso registrado', 'success');
            onClose();
        } catch (err) {
            if (err?.message === 'DATE_CONFLICT') {
                toast('Ya existe un registro en esa fecha', 'warning');
            } else {
                console.error(err);
                toast('Error al guardar el registro', 'error');
            }
        } finally {
            setIsSaving(false);
        }
    };

    const useSameAsLast = () => {
        if (lastEntry) setWeight(lastEntry.weight);
    };

    return (
        <AnimatePresence>
            {isOpen && (
                <div className="fixed inset-0 z-[210] flex items-end md:items-center justify-center p-0 md:p-6 bg-black/95 backdrop-blur-sm">
                    <motion.div
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        className="absolute inset-0"
                        onClick={onClose}
                    />
                    <motion.div
                        initial={{ opacity: 0, y: 100 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: 100 }}
                        transition={{ type: 'spring', damping: 28, stiffness: 280 }}
                        className="w-full max-w-md relative"
                    >
                        <Card className="p-8 md:p-10 border-accent/20 text-left bg-[#0A0A0B] rounded-t-[2.5rem] md:rounded-3xl shadow-[0_-20px_100px_rgba(0,0,0,1)]">
                            <div className="w-12 h-1 bg-white/10 rounded-full mx-auto mb-6 md:hidden" />

                            <div className="flex items-center justify-between mb-8">
                                <h3 className="text-2xl md:text-3xl font-display font-black text-accent italic uppercase tracking-tight">
                                    {editingEntry ? 'Editar pesaje' : 'Nuevo pesaje'}
                                </h3>
                                <button
                                    onClick={onClose}
                                    className="p-2 text-white/30 hover:text-white/60 transition-colors"
                                    aria-label="Cerrar"
                                >
                                    <X size={20} />
                                </button>
                            </div>

                            <Stepper value={weight} onChange={setWeight} />

                            {lastEntry && !editingEntry && (
                                <button
                                    type="button"
                                    onClick={useSameAsLast}
                                    className="mx-auto mt-2 mb-6 flex items-center gap-2 px-4 py-2 rounded-full bg-white/5 border border-white/10 text-[0.65rem] font-black text-white/50 hover:text-accent hover:border-accent/30 uppercase tracking-widest transition-all"
                                >
                                    <RotateCcw size={11} />
                                    Igual que el último ({lastEntry.weight} kg)
                                </button>
                            )}

                            <div className="space-y-5 mt-4">
                                <div className="space-y-2">
                                    <label className="text-[0.65rem] font-black text-white/30 uppercase tracking-[0.2em] block flex items-center gap-2">
                                        <Calendar size={11} /> Fecha
                                    </label>
                                    <input
                                        type="date"
                                        value={date}
                                        max={toDateId(new Date())}
                                        onChange={(e) => setDate(e.target.value)}
                                        className="w-full h-12 px-4 rounded-xl bg-white/[0.02] border border-white/10 text-white focus:border-accent outline-none font-bold"
                                    />
                                </div>

                                <div className="space-y-2">
                                    <label className="text-[0.65rem] font-black text-white/30 uppercase tracking-[0.2em] block flex items-center gap-2">
                                        <Clock size={11} /> Hora (opcional)
                                    </label>
                                    <input
                                        type="time"
                                        value={time}
                                        onChange={(e) => setTime(e.target.value)}
                                        className="w-full h-12 px-4 rounded-xl bg-white/[0.02] border border-white/10 text-white focus:border-accent outline-none font-bold"
                                    />
                                </div>

                                <div className="space-y-2">
                                    <label className="text-[0.65rem] font-black text-white/30 uppercase tracking-[0.2em] block flex items-center gap-2">
                                        <StickyNote size={11} /> Nota (opcional)
                                    </label>
                                    <input
                                        type="text"
                                        value={note}
                                        onChange={(e) => setNote(e.target.value)}
                                        placeholder="Ej: post-cardio, en ayunas..."
                                        className="w-full h-12 px-4 rounded-xl bg-white/[0.02] border border-white/10 text-white focus:border-accent outline-none text-sm"
                                    />
                                </div>
                            </div>

                            <div className="flex flex-col gap-3 pt-8">
                                <Button
                                    variant="primary"
                                    className="py-5 text-base font-black"
                                    onClick={handleSave}
                                    disabled={isSaving}
                                    icon={Save}
                                >
                                    {isSaving ? 'Guardando...' : 'Guardar registro'}
                                </Button>
                                <Button
                                    variant="ghost"
                                    className="py-4 text-sm font-bold text-white/40"
                                    onClick={onClose}
                                >
                                    Cancelar
                                </Button>
                            </div>
                        </Card>
                    </motion.div>
                </div>
            )}
        </AnimatePresence>
    );
};

export default LogWeightModal;
