import React, { useState, useEffect } from 'react';
import { sheetMotion } from '../ui/motionPresets';
import { AnimatePresence, motion as Motion } from 'framer-motion';
import { ShieldCheck, Calendar, AlertCircle, Trash2, X, Check } from 'lucide-react';
import { Button } from '../ui/Button';
import { Badge } from '../ui/Badge';
import { useToast } from '../ui/Toast';
import { toDateId } from '../../utils/dateUtils';

const REASON_OPTIONS = [
    { key: 'injury', label: 'Lesión' },
    { key: 'sick', label: 'Enfermedad' },
    { key: 'vacation', label: 'Vacaciones' },
    { key: 'personal', label: 'Motivo personal' },
    { key: 'other', label: 'Otro' }
];

export const ProtectStreakModal = ({
    isOpen,
    onClose,
    onSave,
    onDelete,
    existingProtectionsMap = new Map(),
    initialDate = null
}) => {
    const toast = useToast();
    const [selectedDate, setSelectedDate] = useState(() => toDateId(new Date()));
    const [reason, setReason] = useState('');
    const [notes, setNotes] = useState('');
    const [zone, setZone] = useState('');
    const [isSaving, setIsSaving] = useState(false);
    const [isDeleting, setIsDeleting] = useState(false);
    const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);

    // Si la fecha elegida ya tiene una protección registrada
    const existingProtection = existingProtectionsMap.get(selectedDate) || null;
    const isEditing = !!existingProtection;

    useEffect(() => {
        if (!isOpen) {
            setShowDeleteConfirm(false);
            return;
        }
        const targetDate = initialDate ? toDateId(initialDate) : toDateId(new Date());
        setSelectedDate(targetDate);
    }, [isOpen, initialDate]);

    useEffect(() => {
        if (existingProtection) {
            setReason(existingProtection.reason || 'personal');
            setNotes(existingProtection.notes || '');
            setZone(existingProtection.zone || '');
        } else {
            setReason('');
            setNotes('');
            setZone('');
        }
        setShowDeleteConfirm(false);
    }, [selectedDate, existingProtection]);

    if (!isOpen) return null;

    const handleSave = async (e) => {
        e?.preventDefault();
        if (!selectedDate) {
            toast('Selecciona una fecha válida', 'warning');
            return;
        }

        if (!REASON_OPTIONS.some(option => option.key === reason)) {
            toast('Selecciona un motivo obligatorio', 'warning');
            return;
        }

        const trimmedNotes = notes.trim();
        const trimmedZone = zone.trim();
        if (reason === 'injury' && zone && (!trimmedZone || trimmedZone.length > 100)) {
            toast('La zona debe tener entre 1 y 100 caracteres', 'warning');
            return;
        }
        if (trimmedNotes.length > 500) {
            toast('Las notas no pueden superar los 500 caracteres', 'warning');
            return;
        }

        setIsSaving(true);
        try {
            await onSave({
                date: selectedDate,
                reason,
                notes: trimmedNotes,
                ...(reason === 'injury' && trimmedZone ? { zone: trimmedZone } : {}),
                isEditing
            });
            toast(isEditing ? 'Protección actualizada con éxito' : 'Día protegido guardado', 'success');
            onClose();
        } catch (err) {
            console.error('Error saving streak protection:', err);
            toast('Error al guardar la protección de racha', 'error');
        } finally {
            setIsSaving(false);
        }
    };

    const handleDelete = async () => {
        if (!isEditing || !selectedDate) return;
        setIsDeleting(true);
        try {
            await onDelete(selectedDate);
            toast('Protección eliminada', 'success');
            onClose();
        } catch (err) {
            console.error('Error deleting streak protection:', err);
            toast('Error al eliminar la protección', 'error');
        } finally {
            setIsDeleting(false);
            setShowDeleteConfirm(false);
        }
    };

    return (
        <AnimatePresence>
            <div className="fixed inset-0 z-[200] flex items-center justify-center p-4 bg-black/80 backdrop-blur-md">
                <Motion.div
                    {...sheetMotion}
                    className="relative w-full max-w-lg bg-[#0A0A0B] border border-line rounded-2xl p-4 md:p-6 shadow-[0_25px_70px_rgba(0,0,0,0.85)] max-h-[90vh] overflow-y-auto text-left"
                >
                    {/* Header */}
                    <div className="flex items-center justify-between pb-5 border-b border-line">
                        <div className="flex items-center gap-3">
                            <div className="p-3 bg-accent/10 rounded-2xl text-accent">
                                <ShieldCheck size={22} />
                            </div>
                            <div>
                                <Badge variant="primary" className="text-xs font-semibold ">
                                    {isEditing ? 'Modificar protección' : 'Proteger un día'}
                                </Badge>
                                <h2 className="text-xl md:text-2xl font-display font-semibold tracking-tight text-white mt-0.5">
                                    {isEditing ? 'Editar Día Protegido' : 'Proteger Día'}
                                </h2>
                            </div>
                        </div>

                        <button
                            type="button"
                            onClick={onClose}
                            className="p-2 text-ink-2 hover:text-white rounded-xl transition-colors cursor-pointer"
                            aria-label="Cerrar modal"
                        >
                            <X size={20} />
                        </button>
                    </div>

                    {/* Banner si ya existe protección */}
                    {isEditing && (
                        <div className="mt-4 p-3.5 rounded-2xl bg-accent/10 border border-accent/20 flex items-start gap-3">
                            <AlertCircle size={16} className="text-accent shrink-0 mt-0.5" />
                            <div className="text-xs">
                                <p className="font-semibold text-accent">Día ya protegido</p>
                                <p className="text-white/60 text-xs mt-0.5">
                                    Esta fecha ya cuenta con protección. Puedes actualizar el motivo o las notas, o eliminarla.
                                </p>
                            </div>
                        </div>
                    )}

                    <form onSubmit={handleSave} className="space-y-6 mt-6">
                        {/* 1. Selector de fecha */}
                        <div className="space-y-2">
                            <label className="text-xs font-semibold text-ink-2 flex items-center gap-2">
                                <Calendar size={12} className="text-accent" /> Fecha a Proteger (1 día)
                            </label>
                            <input
                                type="date"
                                value={selectedDate}
                                onChange={(e) => setSelectedDate(e.target.value)}
                                required
                                className="w-full h-14 px-4 rounded-2xl bg-surface border border-line text-white font-bold text-sm focus:border-accent focus:bg-surface-2 outline-none transition-all"
                            />
                        </div>

                        {/* 2. Selector obligatorio de motivo */}
                        <div className="space-y-2.5">
                            <label className="text-xs font-semibold text-ink-2 block">
                                Motivo Justificado <span className="text-accent">*</span>
                            </label>
                            <div className="grid grid-cols-2 gap-2.5">
                                {REASON_OPTIONS.map((opt) => {
                                    const isSelected = reason === opt.key;
                                    return (
                                        <button
                                            type="button"
                                            key={opt.key}
                                            onClick={() => setReason(opt.key)}
                                            className={`py-3.5 px-4 rounded-2xl border text-xs font-semibold uppercase  transition-all flex items-center justify-between cursor-pointer active:scale-95 ${
                                                isSelected
                                                    ? 'bg-accent text-black border-accent '
                                                    : 'bg-surface-2 border-line text-ink-2 hover:bg-surface-3 hover:text-white'
                                            }`}
                                        >
                                            <span>{opt.label}</span>
                                            {isSelected && <Check size={14} strokeWidth={3} />}
                                        </button>
                                    );
                                })}
                            </div>
                        </div>

                        {reason === 'injury' && (
                            <label className="block space-y-2 text-xs font-semibold text-ink-2">
                                <span>Zona de la lesión (opcional)</span>
                                <input value={zone} onChange={(e) => setZone(e.target.value)} maxLength={100}
                                    placeholder="Por ejemplo, hombro derecho"
                                    className="w-full p-4 rounded-2xl bg-surface border border-line text-white outline-none focus:border-accent" />
                            </label>
                        )}

                        {/* 3. Campo de notas opcional */}
                        <div className="space-y-2">
                            <div className="flex justify-between items-center">
                                <label className="text-xs font-semibold text-ink-2 block">
                                    Notas Adicionales (Opcional)
                                </label>
                                <span className={`text-xs font-bold ${notes.length > 500 ? 'text-red-400' : 'text-ink-2'}`}>
                                    {notes.length} / 500
                                </span>
                            </div>
                            <textarea
                                value={notes}
                                onChange={(e) => setNotes(e.target.value)}
                                maxLength={500}
                                rows={3}
                                placeholder="Describe brevemente el motivo justificado..."
                                className="w-full p-4 rounded-2xl bg-surface border border-line text-white text-xs focus:border-accent focus:bg-surface-2 outline-none resize-none transition-all placeholder:text-ink-3"
                            />
                        </div>

                        {/* Botones de acción */}
                        <div className="flex flex-col gap-3 pt-2">
                            <Button
                                type="submit"
                                disabled={isSaving || isDeleting}
                                className="w-full py-5 font-semibold bg-accent text-black border-none"
                                icon={ShieldCheck}
                            >
                                {isSaving ? 'Guardando...' : isEditing ? 'Actualizar Protección' : 'Guardar Protección'}
                            </Button>

                            {isEditing && !showDeleteConfirm && (
                                <button
                                    type="button"
                                    onClick={() => setShowDeleteConfirm(true)}
                                    className="w-full py-3.5 text-xs font-semibold text-red-500/70 hover:text-red-400 hover:bg-red-500/10 rounded-2xl transition-all flex items-center justify-center gap-2 cursor-pointer"
                                >
                                    <Trash2 size={15} /> Eliminar protección
                                </button>
                            )}

                            {isEditing && showDeleteConfirm && (
                                <div className="p-4 rounded-2xl bg-red-500/10 border border-red-500/20 space-y-3">
                                    <p className="text-xs font-bold text-red-400 text-center ">
                                        ¿Confirmas eliminar esta protección?
                                    </p>
                                    <div className="flex gap-2">
                                        <button
                                            type="button"
                                            onClick={handleDelete}
                                            disabled={isDeleting}
                                            className="flex-1 py-3 bg-red-500 text-black font-semibold text-xs rounded-xl hover:bg-red-400 transition-all cursor-pointer"
                                        >
                                            {isDeleting ? 'Borrando...' : 'Sí, eliminar'}
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => setShowDeleteConfirm(false)}
                                            className="flex-1 py-3 bg-surface-2 text-white/70 font-semibold text-xs rounded-xl hover:bg-surface-3 transition-all cursor-pointer"
                                        >
                                            Cancelar
                                        </button>
                                    </div>
                                </div>
                            )}

                            {!showDeleteConfirm && (
                                <button
                                    type="button"
                                    onClick={onClose}
                                    className="w-full py-3 text-xs font-bold text-ink-2 hover:text-white transition-colors cursor-pointer"
                                >
                                    Cancelar
                                </button>
                            )}
                        </div>
                    </form>
                </Motion.div>
            </div>
        </AnimatePresence>
    );
};

export default ProtectStreakModal;
