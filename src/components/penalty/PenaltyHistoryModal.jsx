import { useEffect, useId, useRef } from 'react';
import { X } from 'lucide-react';
import { REASON_LABELS } from '../../hooks/useStreakProtections';

export default function PenaltyHistoryModal({ isOpen, view, onClose }) {
    const titleId = useId();
    const dialogRef = useRef(null);
    useEffect(() => {
        if (!isOpen) return;
        const previousFocus = document.activeElement;
        const dialog = dialogRef.current;
        dialog?.querySelector('button')?.focus();
        const handleKey = (event) => {
            if (event.key === 'Escape') onClose();
            if (event.key === 'Tab') {
                const buttons = dialog?.querySelectorAll('button');
                const first = buttons?.[0];
                const last = buttons?.[buttons.length - 1];
                if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
                else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
            }
        };
        document.addEventListener('keydown', handleKey);
        return () => {
            document.removeEventListener('keydown', handleKey);
            previousFocus?.focus();
        };
    }, [isOpen, onClose]);
    if (!isOpen || !view) return null;
    const { totals, history, currency } = view;
    const money = (value) => new Intl.NumberFormat('es-ES', { style: 'currency', currency }).format(value);
    const label = (entry) => {
        if (entry.kind === 'fined') return entry.amount == null ? 'Multa' : `Multa −${money(entry.amount)}`;
        if (entry.kind === 'refunded') return 'Multa revertida';
        if (entry.kind === 'completed') return 'Cumplido';
        if (entry.kind === 'grace') return 'Día de gracia';
        if (entry.kind === 'reward') return `Recompensa +${money(entry.amount || 0)}`;
        return `Protegido${entry.reason ? ` (${REASON_LABELS[entry.reason] || entry.reason})` : ''}`;
    };
    return (
        <div className="fixed inset-0 z-[300] bg-black/70 flex items-end md:items-center justify-center p-4" onClick={onClose}>
            <section ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby={titleId} className="w-full max-w-lg max-h-[85dvh] overflow-y-auto bg-surface border border-line rounded-2xl p-4 md:p-6 mb-[var(--safe-bottom)]" onClick={(event) => event.stopPropagation()}>
                <div className="flex items-center justify-between gap-3">
                    <h2 id={titleId} className="text-base font-semibold">Historial de multas</h2>
                    <button type="button" aria-label="Cerrar historial" onClick={onClose} className="h-11 w-11 rounded-xl bg-surface-2 hover:bg-surface-3 flex items-center justify-center"><X size={20} /></button>
                </div>
                <dl className="grid grid-cols-2 gap-3 my-4 text-sm">
                    <div><dt className="text-ink-2">Multas pagadas</dt><dd className="num text-red-400">{totals.finedCount} · {money(totals.finedAmount)}</dd></div>
                    <div><dt className="text-ink-2">Multas revertidas</dt><dd className="num text-accent">{totals.refundedCount} · {money(totals.refundedAmount)}</dd></div>
                    <div><dt className="text-ink-2">Días cumplidos</dt><dd className="num">{totals.completedCount}</dd></div>
                    <div><dt className="text-ink-2">Días protegidos</dt><dd className="num">{totals.protectedCount}</dd></div>
                    <div><dt className="text-ink-2">Días de gracia</dt><dd className="num">{totals.graceCount}</dd></div>
                    <div><dt className="text-ink-2">Recompensas</dt><dd className="num text-accent">{totals.rewardCount} · {money(totals.rewardAmount)}</dd></div>
                </dl>
                <ul className="divide-y divide-line">
                    {history.map((entry) => <li key={`${entry.date}-${entry.kind}`} className="py-3 flex items-start justify-between gap-3 text-sm">
                        <time dateTime={entry.date} className="num text-ink-2">{entry.date.split('-').reverse().join('/')}</time>
                        <span className={entry.kind === 'fined' ? 'text-red-400 num' : entry.kind === 'refunded' || entry.kind === 'completed' ? 'text-accent' : 'text-streak'}>{label(entry)}</span>
                    </li>)}
                </ul>
                <button type="button" onClick={onClose} className="mt-4 w-full h-11 rounded-xl bg-surface-2 hover:bg-surface-3 text-sm font-medium">Cerrar</button>
            </section>
        </div>
    );
}
