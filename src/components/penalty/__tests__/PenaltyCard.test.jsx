// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { derivePenaltyView } from '../../../utils/penaltyView';

vi.mock('../../../hooks/usePenaltyStatus', () => ({ usePenaltyStatus: () => ({ status: null, days: [], weeklyPlan: null, loading: false }) }));
vi.mock('../../../hooks/useStreakProtections', () => ({ REASON_LABELS: { sick: 'Enfermedad' } }));
import { PenaltyCardView } from '../PenaltyCard';
import PenaltyHistoryModal from '../PenaltyHistoryModal';

afterEach(cleanup);
const makeView = (state) => {
    const view = derivePenaltyView({ status: { penaltyAmount: 10 }, weeklyPlan: { 1: 'r', 3: 'r', 5: 'r' }, now: new Date('2026-10-07T12:00:00Z') });
    return { ...view, lastRun: null, week: { ...view.week, state, needed: state === 'done' ? 0 : 3, remainingDays: 3, deficit: 2, pendingDeficit: 2 } };
};

describe('PenaltyCardView', () => {
    it('muestra racha, gracias, escalado y protección anual y recibe actualizaciones', () => {
        const view = derivePenaltyView({ status: {
            penaltyAmount: 10, cleanWeeksStreak: 2, rewardWeeks: 4, rewardAmount: 20,
            graceDaysLeftThisMonth: 1, currentMultiplier: 1.44, nextPenaltyAmount: 14.4,
            protectedAmountYear: 150, rewardsTotal: 20
        }, weeklyPlan: { 1: 'r' }, now: new Date('2026-10-28T12:00:00Z') });
        const { rerender } = render(<PenaltyCardView view={view} />);
        expect(screen.getByText(/Semanas limpias:/).textContent).toMatch(/2\/4 → 20,00/);
        expect(screen.getByText(/Días de gracia este mes:/).textContent).toContain('1');
        expect(screen.getByText(/Multiplicador/).textContent).toMatch(/×1,44 · siguiente multa 14,40/);
        expect(screen.getByText(/Protegido este año:/).textContent).toContain('150,00');
        rerender(<PenaltyCardView view={{ ...view, rules: { ...view.rules, cleanWeeksStreak: 3, currentMultiplier: 1 } }} />);
        expect(screen.getByText(/Semanas limpias:/).textContent).toContain('3/4');
        expect(screen.queryByText(/Multiplicador/)).toBeNull();
    });
    it.each([
        ['on_track', 'Te faltan 3 sesiones esta semana'],
        ['no_margin', 'Sin margen: te toca entrenar hoy y cada día hasta el domingo'],
        ['deficit', 'Ya no llegas: 2 sesiones sin cubrir'],
        ['done', 'Semana cumplida']
    ])('muestra el texto de %s', (state, text) => {
        render(<PenaltyCardView view={makeView(state)} />);
        expect(screen.getByText(text)).toBeTruthy();
    });

    it('muestra el descanso si hay historial y permite abrirlo', () => {
        const view = { ...makeView('rest'), history: [{ date: '2026-10-05', kind: 'fined', amount: 10 }] };
        const open = vi.fn();
        render(<PenaltyCardView view={view} onOpenHistory={open} />);
        expect(screen.getByText('Sin sesiones programadas esta semana')).toBeTruthy();
        fireEvent.click(screen.getByRole('button', { name: 'Ver historial' }));
        expect(open).toHaveBeenCalledOnce();
    });

    it.each(['loading', 'inactive', 'rest'])('no pinta una tarjeta %s', (caseName) => {
        const view = { ...makeView(caseName === 'rest' ? 'rest' : 'on_track'), loading: caseName === 'loading', active: caseName !== 'inactive' };
        const { container } = render(<PenaltyCardView view={view} />);
        expect(container.innerHTML).toBe('');
    });

    it('no inventa importes sin espejo ni ofrece historial vacío', () => {
        const view = { ...makeView('deficit'), amount: null, lastRun: null };
        render(<PenaltyCardView view={view} />);
        expect(screen.queryByText(/€/)).toBeNull();
        expect(screen.queryByRole('button', { name: 'Ver historial' })).toBeNull();
    });

    it('muestra importes, multas aplicadas y avisos de evaluación', () => {
        const view = { ...makeView('deficit'), history: [{ date: '2026-10-05', kind: 'fined', amount: 7 }], lastRun: { ok: false, stale: true, at: new Date('2026-10-05T10:00:00Z') } };
        view.week.finedThisWeek = 1;
        render(<PenaltyCardView view={view} />);
        expect(screen.getByText(/Multa prevista:/).textContent).toMatch(/20,00/);
        expect(screen.getByText(/En juego:/).textContent).toMatch(/30,00/);
        expect(screen.getByText(/Multas esta semana:/).textContent).toMatch(/7,00/);
        expect(screen.getByText(/La última comprobación automática falló/)).toBeTruthy();
        expect(screen.getByText(/Sin comprobaciones desde/)).toBeTruthy();
    });

    it('ajusta el aviso sin margen si solo queda hoy', () => {
        const view = makeView('no_margin');
        view.week.remainingDays = 1;
        render(<PenaltyCardView view={view} />);
        expect(screen.getByText('Sin margen: te toca entrenar hoy')).toBeTruthy();
    });
});

describe('PenaltyHistoryModal', () => {
    it('distingue una recompensa y un día de gracia de la misma fecha', () => {
        const view = derivePenaltyView({ status: { penaltyAmount: 10 }, days: [
            { date: '2026-10-26', status: 'GRACIA', amount: 0 },
            { date: '2026-10-26', status: 'RECOMPENSA', amount: 20 }
        ] });
        expect(view.totals.graceCount).toBe(1);
        expect(view.totals.rewardAmount).toBe(20);
        render(<PenaltyHistoryModal isOpen view={view} onClose={() => {}} />);
        expect(screen.getByText('Día de gracia')).toBeTruthy();
        expect(screen.getByText(/Recompensa \+20,00/)).toBeTruthy();
    });
    it('muestra totales, etiquetas y motivo; cierra con botón, fondo y Escape', () => {
        const view = derivePenaltyView({ status: { penaltyAmount: 10 }, days: [
            { date: '2026-10-05', status: 'MULTADO', amount: 10 },
            { date: '2026-10-06', status: 'PROTEGIDO', refundedAmount: 10 },
            { date: '2026-10-07', status: 'COMPLETADO' },
            { date: '2026-10-08', status: 'PROTEGIDO', reason: 'sick' }
        ] });
        const close = vi.fn();
        render(<PenaltyHistoryModal isOpen view={view} onClose={close} />);
        const dialog = screen.getByRole('dialog');
        expect(dialog.getAttribute('aria-modal')).toBe('true');
        expect(screen.getByText(/Multa −10,00/)).toBeTruthy();
        expect(screen.getByText('Multa revertida')).toBeTruthy();
        expect(screen.getByText('Cumplido')).toBeTruthy();
        expect(screen.getByText('Protegido (Enfermedad)')).toBeTruthy();
        expect(screen.getByText('Multas pagadas')).toBeTruthy();
        fireEvent.click(dialog);
        expect(close).not.toHaveBeenCalled();
        fireEvent.click(screen.getByRole('button', { name: 'Cerrar historial' }));
        fireEvent.click(dialog.parentElement);
        fireEvent.keyDown(document, { key: 'Escape' });
        expect(close).toHaveBeenCalledTimes(3);
    });
});
