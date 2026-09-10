/**
 * Resolves temporal ranges independently for any entity array (workouts, weight entries, etc.).
 */

import { parseDateId, toDateId } from '../dateUtils.js';

export function parseItemDate(item) {
  if (!item) return null;

  // Handle createdAt (Date object, timestamp number, Firestore Timestamp, or string)
  if (item.createdAt) {
    if (item.createdAt instanceof Date) return item.createdAt;
    if (typeof item.createdAt === 'number') return new Date(item.createdAt);
    if (typeof item.createdAt?.toDate === 'function') return item.createdAt.toDate();
    if (typeof item.createdAt === 'string') {
      const parsed = new Date(item.createdAt);
      if (!isNaN(parsed.getTime())) return parsed;
    }
  }

  // Handle date or fecha string ('YYYY-MM-DD')
  const dateStr = item.date || item.fecha;
  if (typeof dateStr === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    return parseDateId(dateStr);
  } else if (dateStr) {
    const parsed = new Date(dateStr);
    if (!isNaN(parsed.getTime())) return parsed;
  }

  return null;
}

export function filterByRange(items = [], rangeConfig = {}, referenceDate = new Date()) {
  if (!Array.isArray(items) || items.length === 0) return [];

  const rangeType = typeof rangeConfig === 'string' ? rangeConfig : (rangeConfig.type || rangeConfig.range || 'all');
  if (rangeType === 'all') return [...items];

  const now = referenceDate instanceof Date ? referenceDate : new Date(referenceDate);

  // Handle lastN count
  if (rangeType === 'lastN') {
    const count = Number(rangeConfig.count || rangeConfig.lastNCount || 5);
    // Sort descending by date, take N
    const sorted = [...items].sort((a, b) => {
      const da = parseItemDate(a)?.getTime() || 0;
      const db = parseItemDate(b)?.getTime() || 0;
      return db - da;
    });
    return sorted.slice(0, Math.max(1, count));
  }

  // Handle custom date range
  if (rangeType === 'custom') {
    const start = rangeConfig.startDate ? parseDateId(rangeConfig.startDate) : null;
    const end = rangeConfig.endDate ? parseDateId(rangeConfig.endDate) : null;
    if (end) end.setHours(23, 59, 59, 999);

    return items.filter(item => {
      const d = parseItemDate(item);
      if (!d) return false;
      if (start && d < start) return false;
      if (end && d > end) return false;
      return true;
    });
  }

  // Handle this_week
  if (rangeType === 'this_week') {
    const monday = new Date(now);
    const dow = monday.getDay();
    const diffToMonday = dow === 0 ? 6 : dow - 1;
    monday.setDate(monday.getDate() - diffToMonday);
    monday.setHours(0, 0, 0, 0);

    return items.filter(item => {
      const d = parseItemDate(item);
      return d && d >= monday;
    });
  }

  // Handle last_week
  if (rangeType === 'last_week') {
    const currentMonday = new Date(now);
    const dow = currentMonday.getDay();
    const diffToMonday = dow === 0 ? 6 : dow - 1;
    currentMonday.setDate(currentMonday.getDate() - diffToMonday);
    currentMonday.setHours(0, 0, 0, 0);

    const prevMonday = new Date(currentMonday);
    prevMonday.setDate(prevMonday.getDate() - 7);

    const prevSunday = new Date(currentMonday);
    prevSunday.setMilliseconds(-1);

    return items.filter(item => {
      const d = parseItemDate(item);
      return d && d >= prevMonday && d <= prevSunday;
    });
  }

  // Handle this_month
  if (rangeType === 'this_month') {
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
    return items.filter(item => {
      const d = parseItemDate(item);
      return d && d >= monthStart;
    });
  }

  // Handle last_month
  if (rangeType === 'last_month') {
    const monthStart = new Date(now.getFullYear(), now.getMonth() - 1, 1, 0, 0, 0, 0);
    const monthEnd = new Date(now.getFullYear(), now.getMonth(), 0, 23, 59, 59, 999);
    return items.filter(item => {
      const d = parseItemDate(item);
      return d && d >= monthStart && d <= monthEnd;
    });
  }

  // Handle Nd ranges e.g. '30d', '90d', '7d', '14d'
  if (/^\d+d$/.test(rangeType)) {
    const days = parseInt(rangeType.replace('d', ''), 10);
    const cutoff = new Date(now.getTime() - days * 86400000);
    return items.filter(item => {
      const d = parseItemDate(item);
      return d && d >= cutoff;
    });
  }

  return [...items];
}
