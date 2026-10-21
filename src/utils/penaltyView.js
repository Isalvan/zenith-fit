import { getAssignedRoutineIdForDate } from './routineUtils';
import { toZonedDateId, addDaysToDateId as shiftDay, startOfWeekMondayId as mondayId, startOfZonedDate } from './dateUtils';
import { getWorkoutDate } from './workoutDate';

export { toZonedDateId } from './dateUtils';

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

const dayInstant = (id) => new Date(`${id}T00:00:00Z`);

// La medianoche siguiente se convierte por offset, incluyendo los cambios de hora.
function deadlineFor(id, timeZone) {
    return new Date(startOfZonedDate(shiftDay(id, 1), timeZone).getTime() - 1000);
}

function scheduled(plan, id) {
    if (!plan) return false;
    return !!getAssignedRoutineIdForDate(plan, id);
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
        .map((w) => toZonedDateId(getWorkoutDate(w), timeZone)).filter(Boolean);
    const protectedIds = new Set((Array.isArray(protections) ? protections : []).map((p) => p?.date).filter(Boolean));
    const graceIds = new Set((status && Array.isArray(days) ? days : []).filter((d) => d?.status === 'GRACIA').map((d) => d.date));
    const quota = weekIds.filter((id) => scheduled(weeklyPlan, id)).length;
    const done = workoutIds.filter(inWeek).length;
    const protectedCount = [...new Set([...protectedIds, ...graceIds])].filter(inWeek).length;
    const needed = Math.max(0, quota - done - protectedCount);
    const remainingDays = Math.round((dayInstant(endId) - dayInstant(today)) / DAY_MS) + (workoutIds.includes(today) ? 0 : 1);
    const deficit = Math.max(0, needed - remainingDays);
    const history = (status && Array.isArray(days) ? days : []).filter((d) => d?.date && ['MULTADO', 'COMPLETADO', 'PROTEGIDO', 'GRACIA', 'RECOMPENSA'].includes(d.status))
        .map((d) => ({
            date: d.date,
            kind: d.status === 'RECOMPENSA' ? 'reward' : d.status === 'GRACIA' ? 'grace' : d.status === 'MULTADO' ? 'fined' : d.status === 'COMPLETADO' ? 'completed' : d.refundedAmount > 0 ? 'refunded' : 'protected',
            amount: numericAmount(d.amount), refundedAmount: numericAmount(d.refundedAmount), reason: d.reason ?? null
        })).sort((a, b) => b.date.localeCompare(a.date));
    const totals = { finedCount: 0, finedAmount: 0, refundedCount: 0, refundedAmount: 0, completedCount: 0, protectedCount: 0, graceCount: 0, rewardCount: 0, rewardAmount: 0 };
    history.forEach((entry) => {
        totals[`${entry.kind}Count`]++;
        if (entry.kind === 'fined') totals.finedAmount += entry.amount || 0;
        if (entry.kind === 'refunded') totals.refundedAmount += entry.refundedAmount || 0;
        if (entry.kind === 'reward') totals.rewardAmount += entry.amount || 0;
    });
    const finedThisWeek = history.filter((d) => d.kind === 'fined' && inWeek(d.date)).length;
    const amount = numericAmount(status?.penaltyAmount);
    const nextPenaltyAmount = numericAmount(status?.nextPenaltyAmount) ?? amount;
    const at = asDate(status?.lastRun?.at);
    const evaluatedAt = asDate(status?.evaluatedAt);
    const flexibleWeekly = status?.flexibleWeekly !== false;
    return {
        configured: !!status, active: !status?.planEffectiveFrom || today >= status.planEffectiveFrom,
        amount, currency: 'EUR', flexibleWeekly,
        rules: status?.cleanWeeksStreak == null ? null : {
            cleanWeeksStreak: numericAmount(status.cleanWeeksStreak) ?? 0,
            rewardWeeks: numericAmount(status.rewardWeeks) ?? 4,
            rewardAmount: numericAmount(status.rewardAmount),
            graceDaysLeftThisMonth: numericAmount(status.graceDaysLeftThisMonth),
            currentMultiplier: numericAmount(status.currentMultiplier) ?? 1,
            nextPenaltyAmount, protectedAmountYear: numericAmount(status.protectedAmountYear),
            rewardsTotal: numericAmount(status.rewardsTotal)
        },
        week: {
            startId, endId, quota, done, protectedCount, needed, remainingDays, deficit, finedThisWeek,
            pendingDeficit: Math.max(0, deficit - finedThisWeek), atRisk: nextPenaltyAmount == null ? null : nextPenaltyAmount * needed,
            state: quota === 0 ? 'rest' : needed === 0 ? 'done' : deficit > 0 ? 'deficit' : needed === remainingDays ? 'no_margin' : 'on_track',
            deadline: deadlineFor(endId, timeZone), todayScheduled: scheduled(weeklyPlan, today)
        },
        lastRun: status ? {
            ok: status.lastRun?.ok ?? null, at, message: status.lastRun?.message ?? null,
            stale: !evaluatedAt || current - evaluatedAt > 36 * 3600000
        } : null,
        history, totals,
        ...(!flexibleWeekly ? { strict: { pending: [shiftDay(today, -1), today]
            .filter((id) => scheduled(weeklyPlan, id) && !protectedIds.has(id) && !graceIds.has(id) && !workoutIds.some((w) => w >= id && w <= shiftDay(id, 1)))
            .map((dateId) => ({ dateId, deadline: deadlineFor(shiftDay(dateId, 1), timeZone) })) } } : {})
    };
}
