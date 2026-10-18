import { getAssignedRoutineIdForDate } from './routineUtils';

const DEFAULT_ZONE = 'Europe/Madrid';
const DAY_MS = 86400000;
const asDate = (value) => {
    if (value == null) return null;
    const date = value instanceof Date ? value : value?.toDate?.() ?? new Date(value);
    return Number.isFinite(date?.getTime?.()) ? date : null;
};
const zoneOrDefault = (zone) => {
    try {
        new Intl.DateTimeFormat('en', { timeZone: zone }).format(0);
        return zone || DEFAULT_ZONE;
    } catch {
        return DEFAULT_ZONE;
    }
};

export function toZonedDateId(date, timeZone = DEFAULT_ZONE) {
    const instant = asDate(date);
    if (!instant) return null;
    const parts = new Intl.DateTimeFormat('en', {
        timeZone: zoneOrDefault(timeZone), year: 'numeric', month: '2-digit', day: '2-digit'
    }).formatToParts(instant);
    const part = (type) => parts.find((p) => p.type === type).value;
    return `${part('year')}-${part('month')}-${part('day')}`;
}

const dayInstant = (id) => new Date(`${id}T00:00:00Z`);
const shiftDay = (id, count) => new Date(dayInstant(id).getTime() + count * DAY_MS).toISOString().slice(0, 10);
const mondayId = (id) => shiftDay(id, -((dayInstant(id).getUTCDay() + 6) % 7));

// La medianoche siguiente se convierte por offset, incluyendo los cambios de hora.
function deadlineFor(id, timeZone) {
    const target = dayInstant(shiftDay(id, 1)).getTime();
    let instant = target;
    const formatter = new Intl.DateTimeFormat('en', {
        timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
        hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'
    });
    for (let i = 0; i < 4; i++) {
        const parts = formatter.formatToParts(new Date(instant));
        const get = (type) => Number(parts.find((p) => p.type === type).value);
        const local = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second'));
        instant += target - local;
    }
    return new Date(instant - 1000);
}

function scheduled(plan, id) {
    if (!plan) return false;
    const [year, month, day] = id.split('-').map(Number);
    let adjusted = plan;
    // El helper usa fechas locales: fijamos el ciclo con días civiles para evitar DST y zona del navegador.
    if (plan.weeks && !(typeof plan.manualActiveWeek === 'number' && plan.manualActiveWeek >= 0)) {
        const count = plan.weeksCount || Object.keys(plan.weeks).length || 1;
        const start = asDate(plan.startDate);
        const startId = start ? start.toISOString().slice(0, 10) : id;
        const diff = Math.round((dayInstant(mondayId(id)) - dayInstant(mondayId(startId))) / (7 * DAY_MS));
        adjusted = { ...plan, manualActiveWeek: ((diff % count) + count) % count };
    }
    return !!getAssignedRoutineIdForDate(adjusted, new Date(year, month - 1, day, 12));
}

export const countsTowardQuota = (workout) => !!workout && workout.sessionType !== 'cardio';
const numericAmount = (value) => typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null;

export function derivePenaltyView(input = {}) {
    const { status = null, days = [], weeklyPlan = null, workouts = [], protections = [], now = new Date() } = input || {};
    const timeZone = zoneOrDefault(status?.timezone || DEFAULT_ZONE);
    const current = asDate(now) || new Date();
    const today = toZonedDateId(current, timeZone);
    const startId = mondayId(today);
    const endId = shiftDay(startId, 6);
    const weekIds = Array.from({ length: 7 }, (_, index) => shiftDay(startId, index));
    const inWeek = (id) => id && id >= startId && id <= endId;
    const workoutIds = (Array.isArray(workouts) ? workouts : []).filter(countsTowardQuota)
        .map((w) => toZonedDateId(w.createdAt, timeZone)).filter(Boolean);
    const protectedIds = new Set((Array.isArray(protections) ? protections : []).map((p) => p?.date).filter(Boolean));
    const quota = weekIds.filter((id) => scheduled(weeklyPlan, id)).length;
    const done = workoutIds.filter(inWeek).length;
    const protectedCount = [...protectedIds].filter(inWeek).length;
    const needed = Math.max(0, quota - done - protectedCount);
    const remainingDays = Math.round((dayInstant(endId) - dayInstant(today)) / DAY_MS) + (workoutIds.includes(today) ? 0 : 1);
    const deficit = Math.max(0, needed - remainingDays);
    const history = (status && Array.isArray(days) ? days : []).filter((d) => d?.date && ['MULTADO', 'COMPLETADO', 'PROTEGIDO'].includes(d.status))
        .map((d) => ({
            date: d.date,
            kind: d.status === 'MULTADO' ? 'fined' : d.status === 'COMPLETADO' ? 'completed' : d.refundedAmount > 0 ? 'refunded' : 'protected',
            amount: numericAmount(d.amount), refundedAmount: numericAmount(d.refundedAmount), reason: d.reason ?? null
        })).sort((a, b) => b.date.localeCompare(a.date));
    const totals = { finedCount: 0, finedAmount: 0, refundedCount: 0, refundedAmount: 0, completedCount: 0, protectedCount: 0 };
    history.forEach((entry) => {
        totals[`${entry.kind}Count`]++;
        if (entry.kind === 'fined') totals.finedAmount += entry.amount || 0;
        if (entry.kind === 'refunded') totals.refundedAmount += entry.refundedAmount || 0;
    });
    const finedThisWeek = history.filter((d) => d.kind === 'fined' && inWeek(d.date)).length;
    const amount = numericAmount(status?.penaltyAmount);
    const at = asDate(status?.lastRun?.at);
    const evaluatedAt = asDate(status?.evaluatedAt);
    const flexibleWeekly = status?.flexibleWeekly !== false;
    return {
        configured: !!status, active: !status?.planEffectiveFrom || today >= status.planEffectiveFrom,
        amount, currency: 'EUR', flexibleWeekly,
        week: {
            startId, endId, quota, done, protectedCount, needed, remainingDays, deficit, finedThisWeek,
            pendingDeficit: Math.max(0, deficit - finedThisWeek), atRisk: amount == null ? null : amount * needed,
            state: quota === 0 ? 'rest' : needed === 0 ? 'done' : deficit > 0 ? 'deficit' : needed === remainingDays ? 'no_margin' : 'on_track',
            deadline: deadlineFor(endId, timeZone), todayScheduled: scheduled(weeklyPlan, today)
        },
        lastRun: status ? {
            ok: status.lastRun?.ok ?? null, at, message: status.lastRun?.message ?? null,
            stale: !evaluatedAt || current - evaluatedAt > 36 * 3600000
        } : null,
        history, totals,
        ...(!flexibleWeekly ? { strict: { pending: [shiftDay(today, -1), today]
            .filter((id) => scheduled(weeklyPlan, id) && !protectedIds.has(id) && !workoutIds.some((w) => w >= id && w <= shiftDay(id, 1)))
            .map((dateId) => ({ dateId, deadline: deadlineFor(shiftDay(dateId, 1), timeZone) })) } } : {})
    };
}
