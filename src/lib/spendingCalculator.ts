import { DailySpendingAnalysis, AssessmentLevel, Transaction, MonthlyBudget } from '@/types';
import { getMonthProgress, getCycleProgress, getCycleDates, isDateInCycle, parseISO, isSameDay } from './dateUtils';
import { subtractMoney, toCents, fromCents } from './currency';

export interface SpendingCalculationOptions {
  transactions: Transaction[];
  monthlyBudget: MonthlyBudget | null;
  year: number;
  month: number; // 1-12
  todayDateStr?: string;
  budgetCycleStartDay?: number; // e.g. 28 for salary cycle
}

/**
 * Calculates spending pace, daily allowance, month-end projection, and assessment.
 * Supports custom salary/budget cycles (e.g. 28th to 27th) and separates salary income.
 */
export function calculateDailySpending(options: SpendingCalculationOptions): DailySpendingAnalysis {
  const { transactions, monthlyBudget, year, month, todayDateStr, budgetCycleStartDay = 1 } = options;
  const now = todayDateStr ? parseISO(todayDateStr) : new Date();

  // If budgetCycleStartDay > 1 (e.g. 28 for salary cycle), calculate progress across the cycle
  const progress =
    budgetCycleStartDay > 1
      ? getCycleProgress(year, month, budgetCycleStartDay, now)
      : getMonthProgress(year, month, now);

  const { startStr, endStr } = getCycleDates(year, month, budgetCycleStartDay);
  const totalBudget = monthlyBudget ? Number(monthlyBudget.total_budget) : 0;

  // Filter transactions strictly for this cycle / month
  const monthTransactions = transactions.filter((t) => {
    return isDateInCycle(t.transaction_date, year, month, budgetCycleStartDay);
  });

  // Calculate total eligible expenses and separate salary vs other income:
  // - expenses add to total
  // - refunds reduce total
  // - transfers are NOT counted as expenses
  // - salary is tracked separately from other income sources
  let totalExpensesCents = 0;
  let spentTodayCents = 0;
  let salaryIncomeCents = 0;
  let otherIncomeCents = 0;

  for (const t of monthTransactions) {
    const amtCents = toCents(Number(t.amount) || 0);

    if (t.type === 'expense') {
      totalExpensesCents += amtCents;
    } else if (t.type === 'refund') {
      totalExpensesCents = Math.max(0, totalExpensesCents - amtCents);
    } else if (t.type === 'income') {
      // Check if Salary (category id c1111111-1111-1111-1111-111111111112 or keyword match)
      const descLower = (t.description || '').toLowerCase();
      const isSalary =
        t.category_id === 'c1111111-1111-1111-1111-111111111112' ||
        /salary|paycheck|payroll|مرتب|راتب|قبض/i.test(descLower);

      if (isSalary) {
        salaryIncomeCents += amtCents;
      } else {
        otherIncomeCents += amtCents;
      }
    }

    // Check if spent today
    try {
      const d = parseISO(t.transaction_date);
      if (isSameDay(d, now)) {
        if (t.type === 'expense') {
          spentTodayCents += amtCents;
        } else if (t.type === 'refund') {
          spentTodayCents = Math.max(0, spentTodayCents - amtCents);
        }
      }
    } catch {
      // ignore invalid date
    }
  }

  const totalExpenses = fromCents(totalExpensesCents);
  const spentToday = fromCents(spentTodayCents);
  const totalIncome = fromCents(salaryIncomeCents + otherIncomeCents);
  const salaryIncome = fromCents(salaryIncomeCents);
  const otherIncome = fromCents(otherIncomeCents);

  // R = B - E
  const remainingBudget = subtractMoney(totalBudget, totalExpenses);

  // Days:
  // D = remaining budget days, including today if period hasn't ended
  const remainingDays = progress.remainingDays;
  const elapsedDays = Math.max(1, progress.elapsedDays);

  // Remaining daily allowance = max(0, R) / max(1, D)
  const safeRemainingBudget = Math.max(0, remainingBudget);
  const recommendedDailyPace = remainingDays > 0 ? safeRemainingBudget / Math.max(1, remainingDays) : 0;

  // Average daily spending so far
  const averageDailySpending = elapsedDays > 0 ? totalExpenses / elapsedDays : 0;

  // Budget consumption percentage:
  // Total eligible expenses / Monthly budget * 100
  const budgetConsumptionPct =
    totalBudget > 0 ? (totalExpenses / totalBudget) * 100 : totalExpenses > 0 ? 100 : 0;

  // Projected month-end spending:
  // Projected = average daily spending * total days in cycle
  // If no transactions yet, projection is 0
  const isPast = 'isPastCycle' in progress ? progress.isPastCycle : progress.isPastMonth;
  const isCurrent = 'isCurrentCycle' in progress ? progress.isCurrentCycle : progress.isCurrentMonth;

  const projectedMonthEndSpending =
    totalExpenses > 0
      ? isPast
        ? totalExpenses
        : averageDailySpending * progress.totalDays
      : 0;

  const projectedVariance = totalBudget > 0 ? totalBudget - projectedMonthEndSpending : 0;

  // When there are fewer than 3 days of data or zero transactions, mark projection as preliminary
  const isPreliminary = isCurrent && (elapsedDays < 3 || monthTransactions.length < 3);

  // Determine Assessment Level & Explanation
  let assessmentLevel: AssessmentLevel = 'within_budget';
  let assessmentTitle = 'Within Budget';
  let assessmentTitleAr = 'ضمن الميزانية';
  let assessmentExplanation = 'Your spending is currently at a healthy, sustainable pace.';
  let assessmentExplanationAr = 'معدل إنفاقك حالياً متوازن ومستدام حتى موعد الراتب القادم.';

  if (totalBudget === 0) {
    assessmentLevel = 'within_budget';
    assessmentTitle = 'No Budget Set';
    assessmentTitleAr = 'لم يتم تحديد ميزانية';
    assessmentExplanation = 'Set a monthly budget to unlock spending velocity and daily pacing insights.';
    assessmentExplanationAr = 'حدد ميزانية شهرية لتفعيل تحليل وتيرة الإنفاق والمخصص اليومي.';
  } else if (totalExpenses > totalBudget) {
    assessmentLevel = 'exceeded';
    assessmentTitle = 'Budget Exceeded';
    assessmentTitleAr = 'تم تجاوز الميزانية';
    assessmentExplanation = `You have exceeded your monthly budget by ${fromCents(totalExpensesCents - toCents(totalBudget)).toFixed(2)}. Focus on essential expenses for the remainder of the cycle.`;
    assessmentExplanationAr = `تجاوزت ميزانيتك الشهرية بمقدار ${fromCents(totalExpensesCents - toCents(totalBudget)).toFixed(2)}. يُنصح بالتركيز على النفقات الضرورية لبقية دورة الراتب.`;
  } else if (budgetConsumptionPct >= 85) {
    assessmentLevel = 'approaching_limit';
    assessmentTitle = 'Approaching Budget Limit';
    assessmentTitleAr = 'تقترب من الحد الأقصى للميزانية';
    assessmentExplanation = `You have used ${budgetConsumptionPct.toFixed(0)}% of your monthly budget with ${remainingDays} days remaining. Keep daily spending below ${recommendedDailyPace.toFixed(0)} to stay on target.`;
    assessmentExplanationAr = `استهلكت ${budgetConsumptionPct.toFixed(0)}% من الميزانية مع بقاء ${remainingDays} يوماً. حافظ على إنفاق يومي أقل من ${recommendedDailyPace.toFixed(0)} للالتزام بالميزانية.`;
  } else if (averageDailySpending > recommendedDailyPace * 1.2 && elapsedDays >= 3) {
    assessmentLevel = 'above_pace';
    assessmentTitle = 'Above Recommended Pace';
    assessmentTitleAr = 'أعلى من الوتيرة الموصى بها';
    assessmentExplanation = `Your recent average of ${averageDailySpending.toFixed(0)}/day is higher than the sustainable target of ${recommendedDailyPace.toFixed(0)}/day. Pacing adjustments will keep you comfortable.`;
    assessmentExplanationAr = `متوسط إنفاقك الحالي (${averageDailySpending.toFixed(0)}/يوم) أعلى من المعدل المستدام (${recommendedDailyPace.toFixed(0)}/يوم). تعديل بسيط في الوتيرة يبقيك في منطقة الأمان.`;
  }

  return {
    monthly_budget: totalBudget,
    total_expenses: totalExpenses,
    total_income: totalIncome,
    salary_income: salaryIncome,
    other_income: otherIncome,
    remaining_budget: remainingBudget,
    total_days_in_month: progress.totalDays,
    elapsed_days: elapsedDays,
    remaining_days: remainingDays,
    spent_today: spentToday,
    average_daily_spending: averageDailySpending,
    recommended_daily_pace: recommendedDailyPace,
    budget_consumption_pct: budgetConsumptionPct,
    projected_month_end_spending: projectedMonthEndSpending,
    projected_variance: projectedVariance,
    is_preliminary: isPreliminary,
    assessment_level: assessmentLevel,
    assessment_title: assessmentTitle,
    assessment_title_ar: assessmentTitleAr,
    assessment_explanation: assessmentExplanation,
    assessment_explanation_ar: assessmentExplanationAr,
    cycle_start_date: startStr,
    cycle_end_date: endStr,
    cycle_start_day: budgetCycleStartDay,
  };
}
