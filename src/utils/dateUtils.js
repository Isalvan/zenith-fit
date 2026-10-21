/**
 * Calendario de negocio en Europe/Madrid, independiente del dispositivo.
 */

export const DATE_ID_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export const isValidDateId = (value) => {
    if (typeof value !== 'string' || !DATE_ID_PATTERN.test(value)) return false;
    const [year, month, day] = value.split('-').map(Number);
    const parsed = new Date(`${value}T00:00:00Z`);
    return parsed.getUTCFullYear() === year
        && parsed.getUTCMonth() === month - 1
        && parsed.getUTCDate() === day;
};

export const MADRID_TIME_ZONE = 'Europe/Madrid';

export const toZonedDateId = (date, timeZone = MADRID_TIME_ZONE) => {
    if (typeof date === 'string' && DATE_ID_PATTERN.test(date)) {
        if (!isValidDateId(date)) throw new RangeError('INVALID_DATE');
        return date;
    }

    if (date == null) return null;
    const normalized = typeof date?.toDate === 'function' ? date.toDate() : date;
    const d = normalized instanceof Date ? normalized : new Date(normalized);
    if (Number.isNaN(d.getTime())) return null;
    const parts = new Intl.DateTimeFormat('en', {
        timeZone, year: 'numeric', month: '2-digit', day: '2-digit'
    }).formatToParts(d);
    const part = (type) => parts.find((p) => p.type === type).value;
    return `${part('year')}-${part('month')}-${part('day')}`;
};

export const toMadridDateId = (date) => {
    const id = toZonedDateId(date);
    if (!id) throw new RangeError('INVALID_DATE');
    return id;
};

export const toDateId = toMadridDateId;

// UTC representa únicamente el calendario: nunca se suman horas de un día local.
const calendarDate = (id) => {
    if (!isValidDateId(id)) throw new RangeError('INVALID_DATE');
    return new Date(`${id}T00:00:00Z`);
};

export const addDaysToDateId = (id, days) => {
    const date = calendarDate(id);
    date.setUTCDate(date.getUTCDate() + days);
    return date.toISOString().slice(0, 10);
};

export const madridDayOfWeek = (date) => calendarDate(toMadridDateId(date)).getUTCDay();

export const startOfWeekMondayId = (date) => {
    const id = toMadridDateId(date);
    return addDaysToDateId(id, -((madridDayOfWeek(id) + 6) % 7));
};

export const daysBetweenDateIds = (a, b) => (calendarDate(b) - calendarDate(a)) / 86400000;

export const startOfZonedDate = (id, timeZone = MADRID_TIME_ZONE) => {
    const target = calendarDate(id).getTime();
    let instant = target;
    const formatter = new Intl.DateTimeFormat('en', {
        timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
        hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'
    });
    for (let i = 0; i < 4; i++) {
        const parts = formatter.formatToParts(new Date(instant));
        const get = (type) => Number(parts.find((p) => p.type === type).value);
        instant += target - Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second'));
    }
    return new Date(instant);
};

export const nextMadridMidnight = (date) => startOfZonedDate(addDaysToDateId(toMadridDateId(date), 1));

export const parseDateId = (id) => {
    if (!isValidDateId(id)) return new Date(Number.NaN);
    const [y, m, d] = id.split('-').map(Number);
    return new Date(y, m - 1, d);
};

export const daysBetween = (a, b) => {
    const ms = 1000 * 60 * 60 * 24;
    const da = new Date(a.getFullYear(), a.getMonth(), a.getDate());
    const dbb = new Date(b.getFullYear(), b.getMonth(), b.getDate());
    return Math.round((dbb - da) / ms);
};
