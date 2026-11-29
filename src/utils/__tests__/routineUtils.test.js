import { afterEach, describe, expect, it, vi } from 'vitest';
import { getCurrentCycleWeek } from '../routineUtils';

const NativeDate = Date;

// Calendario local de Madrid para marzo de 2026, independiente de la TZ del proceso.
// Los campos UTC representan los días locales y getTime aplica el desfase CET/CEST.
class MadridMarchDate extends NativeDate {
  getDay() { return this.getUTCDay(); }
  getDate() { return this.getUTCDate(); }
  getMonth() { return this.getUTCMonth(); }
  getFullYear() { return this.getUTCFullYear(); }
  setDate(day) { return this.setUTCDate(day); }
  setHours(...args) { return this.setUTCHours(...args); }
  getTimezoneOffset() { return this.getUTCDate() < 29 ? -60 : -120; }
  getTime() { return super.getTime() + this.getTimezoneOffset() * 60 * 1000; }
}

afterEach(() => vi.unstubAllGlobals());

describe('getCurrentCycleWeek', () => {
  it('cuenta semanas de calendario al cruzar el cambio de hora de marzo', () => {
    vi.stubGlobal('Date', MadridMarchDate);
    const plan = {
      startDate: '2026-03-16', weeksCount: 2,
      weeks: { 0: {}, 1: {} }
    };
    const before = new Date('2026-03-16');
    const after = new Date('2026-03-30');

    // Reproduce las dos semanas con una hora menos que originaban la regresión.
    expect(after.getTime() - before.getTime()).toBe(14 * 24 * 60 * 60 * 1000 - 3600000);
    expect([16, 23, 29, 30].map(day =>
      getCurrentCycleWeek(plan, new Date(`2026-03-${day}`))
    )).toEqual([0, 1, 1, 0]);
  });
});
