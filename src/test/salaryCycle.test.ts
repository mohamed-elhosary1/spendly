import { describe, it, expect } from 'vitest';
import {
  getCycleDates,
  getCycleForDate,
  getCurrentCycle,
  isDateInCycle,
  getCycleProgress,
  formatCycleLabel,
} from '@/lib/dateUtils';
import { calculateDailySpending } from '@/lib/spendingCalculator';
import { Transaction, MonthlyBudget } from '@/types';

describe('Salary-Linked Budget Cycle (28th of the Month)', () => {
  describe('getCycleDates', () => {
    it('calculates correct start and end date range for cycle starting on 28th', () => {
      // November 2026 cycle starts Nov 28 and ends Dec 27
      const cycle = getCycleDates(2026, 11, 28);
      expect(cycle.startStr).toBe('2026-11-28');
      expect(cycle.endStr).toBe('2026-12-27');
      // Nov 28, 29, 30 (3 days) + Dec 1..27 (27 days) = 30 days
      expect(cycle.totalDays).toBe(30);
    });

    it('handles year rollover correctly across December and January', () => {
      // December 2026 cycle starts Dec 28, 2026 and ends Jan 27, 2027
      const cycle = getCycleDates(2026, 12, 28);
      expect(cycle.startStr).toBe('2026-12-28');
      expect(cycle.endStr).toBe('2027-01-27');
      // Dec 28, 29, 30, 31 (4 days) + Jan 1..27 (27 days) = 31 days
      expect(cycle.totalDays).toBe(31);
    });

    it('falls back cleanly to standard calendar month for startDay = 1', () => {
      const cycle = getCycleDates(2026, 11, 1);
      expect(cycle.startStr).toBe('2026-11-01');
      expect(cycle.endStr).toBe('2026-11-30');
      expect(cycle.totalDays).toBe(30);
    });
  });

  describe('getCycleForDate', () => {
    it('maps dates before the 28th to the previous salary cycle', () => {
      // Nov 27 is the last day of the October salary cycle (Oct 28 - Nov 27)
      const cycleBefore = getCycleForDate('2026-11-27', 28);
      expect(cycleBefore).toEqual({ year: 2026, month: 10 });

      // Nov 1 is inside the October salary cycle
      const cycleNov1 = getCycleForDate('2026-11-01', 28);
      expect(cycleNov1).toEqual({ year: 2026, month: 10 });
    });

    it('maps dates on or after the 28th to the new salary cycle', () => {
      // Nov 28 is day 1 of the November salary cycle
      const cycleStart = getCycleForDate('2026-11-28', 28);
      expect(cycleStart).toEqual({ year: 2026, month: 11 });

      // Nov 29 is day 2 of the November salary cycle
      const cycleToday = getCycleForDate('2026-11-29', 28);
      expect(cycleToday).toEqual({ year: 2026, month: 11 });

      // Dec 27 is the last day of the November salary cycle
      const cycleEnd = getCycleForDate('2026-12-27', 28);
      expect(cycleEnd).toEqual({ year: 2026, month: 11 });

      // Dec 28 enters the December salary cycle
      const cycleDecStart = getCycleForDate('2026-12-28', 28);
      expect(cycleDecStart).toEqual({ year: 2026, month: 12 });
    });

    it('maps early January dates before the 28th to the December salary cycle with previous year', () => {
      // Jan 15, 2027 belongs to December 2026 cycle
      const cycleJan = getCycleForDate('2027-01-15', 28);
      expect(cycleJan).toEqual({ year: 2026, month: 12 });
    });
  });

  describe('isDateInCycle & Transaction Separation', () => {
    it('strictly separates transactions between adjacent salary cycles', () => {
      // Cycle: 2026-11 (Nov 28 - Dec 27)
      expect(isDateInCycle('2026-11-27', 2026, 11, 28)).toBe(false); // belongs to Oct cycle
      expect(isDateInCycle('2026-11-28', 2026, 11, 28)).toBe(true);  // cycle day 1
      expect(isDateInCycle('2026-11-29', 2026, 11, 28)).toBe(true);  // cycle day 2
      expect(isDateInCycle('2026-12-15', 2026, 11, 28)).toBe(true);  // mid cycle
      expect(isDateInCycle('2026-12-27', 2026, 11, 28)).toBe(true);  // cycle last day
      expect(isDateInCycle('2026-12-28', 2026, 11, 28)).toBe(false); // belongs to Dec cycle
    });
  });

  describe('getCycleProgress', () => {
    it('calculates correct elapsed and remaining days on day 2 of the cycle', () => {
      // Cycle: Nov 28 – Dec 27, 2026 (30 total days)
      // Reference date: 2026-11-29
      const progress = getCycleProgress(2026, 11, 28, new Date(2026, 10, 29));
      expect(progress.totalDays).toBe(30);
      expect(progress.elapsedDays).toBe(2);
      expect(progress.remainingDays).toBe(29); // 30 - 2 + 1 = 29 days including today
      expect(progress.isCurrentCycle).toBe(true);
    });
  });

  describe('formatCycleLabel', () => {
    it('formats cycle label in English and Arabic', () => {
      const enLabel = formatCycleLabel(2026, 11, 28, 'en');
      expect(enLabel).toContain('28 Nov');
      expect(enLabel).toContain('27 Dec 2026');

      const arLabel = formatCycleLabel(2026, 11, 28, 'ar');
      expect(arLabel).toContain('28');
      expect(arLabel).toContain('27');
    });
  });

  describe('calculateDailySpending with Salary Cycle (startDay = 28)', () => {
    const monthlyBudget: MonthlyBudget = {
      id: 'b1',
      user_id: 'u1',
      year: 2026,
      month: 11,
      total_budget: 15000,
      currency: 'EGP',
    };

    const mixedTransactions: Transaction[] = [
      // Belongs to PREVIOUS cycle (Nov 15) -> MUST BE EXCLUDED from Nov 28 cycle
      {
        id: 't_old',
        user_id: 'u1',
        type: 'expense',
        amount: 4000,
        currency: 'EGP',
        category_id: 'c1',
        description: 'Old cycle purchase',
        transaction_date: '2026-11-15',
      },
      // Belongs to PREVIOUS cycle (Nov 27, the day before salary) -> MUST BE EXCLUDED
      {
        id: 't_day_before',
        user_id: 'u1',
        type: 'expense',
        amount: 500,
        currency: 'EGP',
        category_id: 'c1',
        description: 'Pre-salary purchase',
        transaction_date: '2026-11-27',
      },
      // Belongs to CURRENT cycle (Nov 28, Salary day!)
      {
        id: 't_salary',
        user_id: 'u1',
        type: 'income',
        amount: 25000,
        currency: 'EGP',
        category_id: 'c1111111-1111-1111-1111-111111111112', // Salary Category
        description: 'Monthly Salary - Nov 28',
        transaction_date: '2026-11-28',
      },
      // Freelance Income (Other Income) in CURRENT cycle
      {
        id: 't_freelance',
        user_id: 'u1',
        type: 'income',
        amount: 3000,
        currency: 'EGP',
        category_id: 'c_freelance',
        description: 'Side Project Income',
        transaction_date: '2026-11-29',
      },
      // Expense in CURRENT cycle (Nov 29)
      {
        id: 't_new_exp',
        user_id: 'u1',
        type: 'expense',
        amount: 1500,
        currency: 'EGP',
        category_id: 'c_food',
        description: 'Groceries for the new month',
        transaction_date: '2026-11-29',
      },
    ];

    it('strictly filters expenses to the active salary cycle and separates salary from other income', () => {
      const result = calculateDailySpending({
        transactions: mixedTransactions,
        monthlyBudget,
        year: 2026,
        month: 11,
        todayDateStr: '2026-11-29',
        budgetCycleStartDay: 28,
      });

      // 1. Total expenses must ONLY be 1500 (Nov 15 and Nov 27 transactions are excluded!)
      expect(result.total_expenses).toBe(1500);

      // 2. Remaining budget = 15000 - 1500 = 13500
      expect(result.remaining_budget).toBe(13500);

      // 3. Cycle dates must be set
      expect(result.cycle_start_date).toBe('2026-11-28');
      expect(result.cycle_end_date).toBe('2026-12-27');
      expect(result.cycle_start_day).toBe(28);

      // 4. Days remaining: 29 days (Nov 29 to Dec 27)
      expect(result.remaining_days).toBe(29);
      expect(result.total_days_in_month).toBe(30);

      // 5. Recommended daily pace = 13500 / 29 ≈ 465.52
      expect(result.recommended_daily_pace).toBeCloseTo(13500 / 29, 2);

      // 6. Strict Income Separation: Salary vs Other
      expect(result.total_income).toBe(28000);
      expect(result.salary_income).toBe(25000);
      expect(result.other_income).toBe(3000);
    });
  });
});
