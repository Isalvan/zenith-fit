import { useEffect, useState } from 'react';
import { CalendarClock, CheckCircle2, TriangleAlert } from 'lucide-react';
import { usePenaltyStatus } from '../../hooks/usePenaltyStatus';
import { derivePenaltyView } from '../../utils/penaltyView';
import PenaltyHistoryModal from './PenaltyHistoryModal';

export function PenaltyCardView({ view, onOpenHistory, className = '', style }) {
    if (!view || view.loading || !view.active || (view.week.state === 'rest' && !view.history.length)) return null;
    const { week, amount, currency, lastRun, history, rules } = view;
    const money = (value) => new Intl.NumberFormat('es-ES', { style: 'currency', currency }).format(value);
    const date = (value) => value ? new Intl.DateTimeFormat('es-ES', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Europe/Madrid' }).format(value) : 'fecha desconocida';
    const danger = week.state === 'deficit';
    const warning = week.state === 'no_margin';
    const positive = week.state === 'done';
    const Icon = positive ? CheckCircle2 : danger || warning ? TriangleAlert : CalendarClock;
    const tone = danger ? 'text-red-400 bg-red-500/15' : warning ? 'text-streak bg-streak/10' : positive ? 'text-accent bg-accent/10' : '';
    const title = {
        rest: 'Sin sesiones programadas esta semana',
        done: 'Semana cumplida',
        on_track: week.needed === 1 ? 'Te falta 1 sesión esta semana' : `Te faltan ${week.needed} sesiones esta semana`,
        no_margin: `Sin margen: te toca entrenar hoy${week.remainingDays > 1 ? ' y cada día hasta el domingo' : ''}`,
        deficit: `Ya no llegas: ${week.deficit} ${week.deficit === 1 ? 'sesión' : 'sesiones'} sin cubrir`
    }[week.state];
    return (
        <section className={`bg-surface border border-line rounded-2xl p-4 md:p-6 ${className}`} style={style} aria-label="Plazo y multas">
            <div className={`flex items-start gap-2 rounded-xl ${tone} ${danger || warning ? 'p-3' : ''}`}>
                <Icon size={20} className="shrink-0 mt-0.5" aria-hidden="true" />
                <h2 className="text-base font-semibold">{title}</h2>
            </div>
            {week.needed > 0 && week.remainingDays > 0 && <p className="text-sm text-ink-2 mt-2">{week.remainingDays === 1 ? 'Queda' : 'Quedan'} <span className="num">{week.remainingDays}</span> {week.remainingDays === 1 ? 'día' : 'días'} · hasta el domingo 23:59</p>}
            {danger && amount != null && <p className="text-sm text-red-400 mt-2">Multa prevista: <span className="num">{money((rules?.nextPenaltyAmount ?? amount) * week.pendingDeficit)}</span></p>}
            {amount != null && week.needed > 0 && <p className="text-sm mt-2">En juego: <span className="num font-semibold">{money(week.atRisk)}</span></p>}
            {week.finedThisWeek > 0 && <p className="text-sm text-red-400 mt-2">Multas esta semana: <span className="num">{week.finedThisWeek}</span>{amount != null && <> (<span className="num">{money(history.filter((d) => d.kind === 'fined' && d.date >= week.startId && d.date <= week.endId).reduce((sum, d) => sum + (d.amount || 0), 0))}</span>)</>}</p>}
            {rules && <div className="mt-3 text-sm text-ink-2 space-y-1">
                {rules.rewardAmount != null && <p>Semanas limpias: <span className="num">{rules.cleanWeeksStreak}/{rules.rewardWeeks} → {money(rules.rewardAmount)}</span></p>}
                {rules.graceDaysLeftThisMonth != null && <p>Días de gracia este mes: <span className="num">{rules.graceDaysLeftThisMonth}</span></p>}
                {rules.currentMultiplier > 1 && rules.nextPenaltyAmount != null && <p>Multiplicador ×{new Intl.NumberFormat('es-ES', { maximumFractionDigits: 4 }).format(rules.currentMultiplier)} · siguiente multa {money(rules.nextPenaltyAmount)}</p>}
                {rules.protectedAmountYear != null && <p>Protegido este año: <span className="num">{money(rules.protectedAmountYear)}</span></p>}
            </div>}
            {lastRun?.ok === false && <p className="text-sm text-ink-2 mt-3">La última comprobación automática falló · {date(lastRun.at)}</p>}
            {lastRun?.stale && <p className="text-sm text-ink-2 mt-2">Sin comprobaciones desde {date(lastRun.at)}</p>}
            {history.length > 0 && <button type="button" onClick={onOpenHistory} className="mt-4 w-full h-11 rounded-xl bg-surface-2 hover:bg-surface-3 text-sm font-medium">Ver historial</button>}
        </section>
    );
}

export default function PenaltyCard({ workouts, protections, className, style }) {
    const { status, days, weeklyPlan, loading } = usePenaltyStatus();
    const [historyOpen, setHistoryOpen] = useState(false);
    const [now, setNow] = useState(() => new Date());
    useEffect(() => {
        const timer = setInterval(() => setNow(new Date()), 60000);
        return () => clearInterval(timer);
    }, []);
    const view = derivePenaltyView({ status, days, weeklyPlan, workouts, protections, now });
    if (loading || !view.active || (view.week.state === 'rest' && !view.history.length)) return null;
    return <>
        <PenaltyCardView view={view} onOpenHistory={() => setHistoryOpen(true)} className={className} style={style} />
        <PenaltyHistoryModal isOpen={historyOpen} view={view} onClose={() => setHistoryOpen(false)} />
    </>;
}
