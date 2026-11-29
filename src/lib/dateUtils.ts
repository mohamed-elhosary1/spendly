import { LanguageCode } from '@/types';
import {
  format,
  parseISO,
  startOfMonth,
  endOfMonth,
  getDaysInMonth,
  getDate,
  isSameDay,
  isSameMonth,
  isToday,
  subDays,
  startOfWeek,
  endOfWeek,
} from 'date-fns';

export const MONTH_NAMES: { en: string[]; ar: string[] } = {
  en: [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December',
  ],
  ar: [
    'يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو',
    'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر',
  ],
};

export function getTodayDateString(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getCurrentYearAndMonth(): { year: number; month: number } {
  const now = new Date();
  return {
    year: now.getFullYear(),
    month: now.getMonth() + 1, // 1-12
  };
}

export function formatDateString(
  dateStr: string,
  language: LanguageCode = 'en',
  formatStr: string = 'PP'
): string {
  try {
    const d = parseISO(dateStr);
    if (isNaN(d.getTime())) return dateStr;

    if (language === 'ar') {
      const year = d.getFullYear();
      const month = MONTH_NAMES.ar[d.getMonth()];
      const day = d.getDate();
      return `${day} ${month} ${year}`;
    }

    return format(d, formatStr);
  } catch {
    return dateStr;
  }
}

export function formatMonthYear(
  year: number,
  month: number, // 1-12
  language: LanguageCode = 'en'
): string {
  const monthIndex = Math.max(0, Math.min(11, month - 1));
  const monthName = MONTH_NAMES[language]?.[monthIndex] || MONTH_NAMES.en[monthIndex];
  return `${monthName} ${year}`;
}

/**
 * Returns days calculation for a given month.
 * If viewing current month:
 *   elapsed_days = current day of month (e.g. on Oct 29, elapsed = 29)
 *   remaining_days = totalDays - elapsed + 1 (including today)
 * If viewing past month:
 *   elapsed_days = totalDays, remaining_days = 0
 * If viewing future month:
 *   elapsed_days = 0, remaining_days = totalDays
 */
export function getMonthProgress(
  year: number,
  month: number,
  referenceDate?: Date
): {
  totalDays: number;
  elapsedDays: number;
  remainingDays: number;
  isCurrentMonth: boolean;
  isPastMonth: boolean;
  isFutureMonth: boolean;
} {
  const targetDate = new Date(year, month - 1, 1);
  const totalDays = getDaysInMonth(targetDate);
  const now = referenceDate || new Date();
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth() + 1;
  const currentDay = now.getDate();

  if (year < currentYear || (year === currentYear && month < currentMonth)) {
    return {
      totalDays,
      elapsedDays: totalDays,
      remainingDays: 0,
      isCurrentMonth: false,
      isPastMonth: true,
      isFutureMonth: false,
    };
  }

  if (year > currentYear || (year === currentYear && month > currentMonth)) {
    return {
      totalDays,
      elapsedDays: 0,
      remainingDays: totalDays,
      isCurrentMonth: false,
      isPastMonth: false,
      isFutureMonth: true,
    };
  }

  // Current month
  const elapsedDays = Math.min(totalDays, Math.max(1, currentDay));
  const remainingDays = Math.max(1, totalDays - elapsedDays + 1);

  return {
    totalDays,
    elapsedDays,
    remainingDays,
    isCurrentMonth: true,
    isPastMonth: false,
    isFutureMonth: false,
  };
}

/**
 * Returns the exact start and end dates (YYYY-MM-DD) for a budget/salary cycle.
 * For startDay = 28 and (2026, 11):
 *   start: '2026-11-28'
 *   end:   '2026-12-27'
 * For startDay = 1 and (2026, 11):
 *   start: '2026-11-01'
 *   end:   '2026-11-30'
 */
export function getCycleDates(
  year: number,
  month: number, // 1-12
  startDay: number = 28
): {
  startDate: Date;
  endDate: Date;
  startStr: string;
  endStr: string;
  totalDays: number;
} {
  const pad = (n: number) => String(n).padStart(2, '0');

  if (startDay <= 1) {
    const lastDay = getDaysInMonth(new Date(year, month - 1, 1));
    const startStr = `${year}-${pad(month)}-01`;
    const endStr = `${year}-${pad(month)}-${pad(lastDay)}`;
    return {
      startDate: new Date(year, month - 1, 1),
      endDate: new Date(year, month - 1, lastDay),
      startStr,
      endStr,
      totalDays: lastDay,
    };
  }

  // startDay > 1 (e.g. 28 for salary day)
  const nextMonth = month === 12 ? 1 : month + 1;
  const nextYear = month === 12 ? year + 1 : year;
  const endDay = startDay - 1;

  const startStr = `${year}-${pad(month)}-${pad(startDay)}`;
  const endStr = `${nextYear}-${pad(nextMonth)}-${pad(endDay)}`;

  const startDate = new Date(year, month - 1, startDay);
  const endDate = new Date(nextYear, nextMonth - 1, endDay);

  const MS_PER_DAY = 1000 * 60 * 60 * 24;
  const startUtc = Date.UTC(year, month - 1, startDay);
  const endUtc = Date.UTC(nextYear, nextMonth - 1, endDay);
  const totalDays = Math.round((endUtc - startUtc) / MS_PER_DAY) + 1;

  return {
    startDate,
    endDate,
    startStr,
    endStr,
    totalDays,
  };
}

/**
 * Given any date string or Date object, determines which (year, month) cycle it belongs to.
 * For startDay = 28:
 *   '2026-11-28' -> { year: 2026, month: 11 }
 *   '2026-11-29' -> { year: 2026, month: 11 }
 *   '2026-11-27' -> { year: 2026, month: 10 } (previous cycle)
 *   '2027-01-05' -> { year: 2026, month: 12 } (Dec 28 - Jan 27)
 */
export function getCycleForDate(
  dateInput: Date | string,
  startDay: number = 28
): { year: number; month: number } {
  let y: number;
  let m: number;
  let d: number;

  if (typeof dateInput === 'string') {
    const parts = dateInput.split('T')[0].split('-').map(Number);
    y = parts[0];
    m = parts[1];
    d = parts[2];
  } else {
    y = dateInput.getFullYear();
    m = dateInput.getMonth() + 1;
    d = dateInput.getDate();
  }

  if (startDay <= 1 || d >= startDay) {
    return { year: y, month: m };
  }

  // d < startDay: belongs to cycle that started on startDay of the previous month
  const prevMonth = m === 1 ? 12 : m - 1;
  const prevYear = m === 1 ? y - 1 : y;
  return { year: prevYear, month: prevMonth };
}

/**
 * Returns the active cycle { year, month } for today.
 */
export function getCurrentCycle(
  startDay: number = 28,
  referenceDate?: Date
): { year: number; month: number } {
  return getCycleForDate(referenceDate || new Date(), startDay);
}

/**
 * Checks whether a transaction date falls strictly within the specified cycle.
 */
export function isDateInCycle(
  dateStr: string,
  year: number,
  month: number,
  startDay: number = 28
): boolean {
  if (!dateStr) return false;
  const cleanDate = dateStr.slice(0, 10);
  const { startStr, endStr } = getCycleDates(year, month, startDay);
  return cleanDate >= startStr && cleanDate <= endStr;
}

/**
 * Returns cycle progress (total days, elapsed, remaining, status).
 */
export function getCycleProgress(
  year: number,
  month: number,
  startDay: number = 28,
  referenceDate?: Date
): {
  totalDays: number;
  elapsedDays: number;
  remainingDays: number;
  isCurrentCycle: boolean;
  isPastCycle: boolean;
  isFutureCycle: boolean;
  startStr: string;
  endStr: string;
} {
  const { startStr, endStr, totalDays } = getCycleDates(year, month, startDay);
  const now = referenceDate || new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  const todayStr = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;

  if (todayStr < startStr) {
    return {
      totalDays,
      elapsedDays: 0,
      remainingDays: totalDays,
      isCurrentCycle: false,
      isPastCycle: false,
      isFutureCycle: true,
      startStr,
      endStr,
    };
  }

  if (todayStr > endStr) {
    return {
      totalDays,
      elapsedDays: totalDays,
      remainingDays: 0,
      isCurrentCycle: false,
      isPastCycle: true,
      isFutureCycle: false,
      startStr,
      endStr,
    };
  }

  // Inside current cycle
  const [sy, sm, sd] = startStr.split('-').map(Number);
  const [ty, tm, td] = todayStr.split('-').map(Number);
  const startUtc = Date.UTC(sy, sm - 1, sd);
  const todayUtc = Date.UTC(ty, tm - 1, td);
  const MS_PER_DAY = 1000 * 60 * 60 * 24;

  const elapsedDays = Math.round((todayUtc - startUtc) / MS_PER_DAY) + 1;
  const remainingDays = Math.max(1, totalDays - elapsedDays + 1);

  return {
    totalDays,
    elapsedDays,
    remainingDays,
    isCurrentCycle: true,
    isPastCycle: false,
    isFutureCycle: false,
    startStr,
    endStr,
  };
}

/**
 * Formats a localized cycle description label (e.g. "28 Nov – 27 Dec 2026" / "28 نوفمبر – 27 ديسمبر 2026")
 */
export function formatCycleLabel(
  year: number,
  month: number,
  startDay: number = 28,
  language: LanguageCode = 'en'
): string {
  const { startStr, endStr } = getCycleDates(year, month, startDay);
  if (startDay <= 1) {
    return formatMonthYear(year, month, language);
  }

  const [sy, sm, sd] = startStr.split('-').map(Number);
  const [ey, em, ed] = endStr.split('-').map(Number);

  const startMonthName = MONTH_NAMES[language]?.[sm - 1] || MONTH_NAMES.en[sm - 1];
  const endMonthName = MONTH_NAMES[language]?.[em - 1] || MONTH_NAMES.en[em - 1];

  if (language === 'ar') {
    if (sy === ey) {
      return `${sd} ${startMonthName} – ${ed} ${endMonthName} ${sy}`;
    }
    return `${sd} ${startMonthName} ${sy} – ${ed} ${endMonthName} ${ey}`;
  }

  const shortStartMonth = startMonthName.slice(0, 3);
  const shortEndMonth = endMonthName.slice(0, 3);

  if (sy === ey) {
    return `${sd} ${shortStartMonth} – ${ed} ${shortEndMonth} ${sy}`;
  }
  return `${sd} ${shortStartMonth} ${sy} – ${ed} ${shortEndMonth} ${ey}`;
}

export {
  parseISO,
  startOfMonth,
  endOfMonth,
  getDaysInMonth,
  getDate,
  isSameDay,
  isSameMonth,
  isToday,
  subDays,
  startOfWeek,
  endOfWeek,
};
