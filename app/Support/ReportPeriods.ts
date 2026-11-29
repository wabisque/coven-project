import type { ReportColumn, ReportCompare, ReportPeriod } from "#app/Support/internal";
import { DAY } from "#app/Support/internal";

// The dates a report covers (P3), and those it's compared with (P4): the stub's reportRange() and its date helpers.
// Whole months, quarters and years follow the fiscal year (S14), which starts in the month `yearStart`; year to date runs
// from its start to today. The period before is the month, quarter or year before (for year to date, as far into the
// fiscal year before; for a custom period, as many days just before it); last year is a year earlier.
export default class ReportPeriods {
  static readonly periods: readonly ReportPeriod[] = ["this-month", "last-month", "this-quarter", "last-quarter", "this-year", "last-year", "year-to-date", "custom"];
  static readonly compares: readonly ReportCompare[] = ["none", "previous", "year"];

  // The columns of a report over a range: the period asked for, then, if asked, the one it's compared with.
  static ranges(period: ReportPeriod, from: string | null, to: string | null, compare: ReportCompare, today: string, yearStart: number): ReportColumn[] {
    const { year, month, day } = ReportPeriods.parts(today);
    const into = (month - yearStart + 12) % 12;
    const span = (startMonth: number, months: number) => ({ from: ReportPeriods.iso(Date.UTC(year, startMonth - 1, 1)), to: ReportPeriods.iso(Date.UTC(year, startMonth - 1 + months, 0)) });
    const earlier = (range: { from: string; to: string }, months: number) => ({ from: ReportPeriods.shiftMonths(range.from, -months), to: ReportPeriods.monthEnd(range.to, -months) });
    let current: { from: string; to: string };
    let previous: { from: string; to: string };

    switch(period) {
      case "this-month":
      case "last-month":
        current = span(month - (period == "last-month" ? 1 : 0), 1);
        previous = earlier(current, 1);
        break;
      case "this-quarter":
      case "last-quarter":
        current = span(month - into % 3 - (period == "last-quarter" ? 3 : 0), 3);
        previous = earlier(current, 3);
        break;
      case "this-year":
      case "last-year":
        current = span(month - into - (period == "last-year" ? 12 : 0), 12);
        previous = earlier(current, 12);
        break;
      case "year-to-date":
        current = { from: ReportPeriods.iso(Date.UTC(year, month - into - 1, 1)), to: ReportPeriods.iso(Date.UTC(year, month - 1, day)) };
        previous = { from: ReportPeriods.shiftMonths(current.from, -12), to: ReportPeriods.shiftMonths(current.to, -12) };
        break;
      case "custom": {
        const start = from ?? today;
        const end = to && to >= start ? to : start;
        const length = Date.parse(`${end}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`);

        current = { from: start, to: end };
        previous = { from: ReportPeriods.iso(Date.parse(`${start}T00:00:00Z`) - length - DAY), to: ReportPeriods.iso(Date.parse(`${start}T00:00:00Z`) - DAY) };
        break;
      }
    }

    const compared = compare == "previous" ? previous : compare == "year" ? { from: ReportPeriods.shiftMonths(current.from, -12), to: ReportPeriods.shiftMonths(current.to, -12) } : null;

    return compared ? [current, compared] : [current];
  }

  // What the dashboard compares (D1): this month, quarter or fiscal year so far, and the same stretch of the one before — as
  // far into it, but not past its end. The stub's periodRange().
  static dashboard(period: "month" | "quarter" | "year", today: string, yearStart: number) {
    const { year, month, day } = ReportPeriods.parts(today);
    // How many months into the fiscal year today is.
    const into = (month - yearStart + 12) % 12;
    const startMonth = period == "month" ? month : period == "quarter" ? month - into % 3 : month - into;
    const from = Date.UTC(year, startMonth - 1, 1);
    const to = Date.UTC(year, month - 1, day);
    const back = period == "month" ? 1 : period == "quarter" ? 3 : 12;
    const previousFrom = Date.UTC(year, startMonth - 1 - back, 1);
    const previousTo = Math.min(previousFrom + (to - from), from - DAY);

    return { from: ReportPeriods.iso(from), to: ReportPeriods.iso(to), previous_from: ReportPeriods.iso(previousFrom), previous_to: ReportPeriods.iso(previousTo) };
  }

  // The last `count` months up to today's, oldest first, each with its first and last day (D6).
  static lastMonths(today: string, count: number): { month: string; from: string; to: string }[] {
    const { year, month } = ReportPeriods.parts(today);

    return Array.from({ length: count }, (_, index) => {
      const start = Date.UTC(year, month - count + index, 1);
      const end = Date.UTC(year, month - count + index + 1, 0);

      return { month: ReportPeriods.iso(start).slice(0, 7), from: ReportPeriods.iso(start), to: ReportPeriods.iso(end) };
    });
  }

  // The days a balance report is as at: the one asked for, then, if asked, a month or a year earlier.
  static days(asAt: string, compare: ReportCompare): string[] {
    return compare == "previous" ? [asAt, ReportPeriods.shiftMonths(asAt, -1)] : compare == "year" ? [asAt, ReportPeriods.shiftMonths(asAt, -12)] : [asAt];
  }

  // A day `months` months on (or back), the same day of the month, or its last if it's shorter.
  static shiftMonths(date: string, months: number): string {
    const { year, month, day } = ReportPeriods.parts(date);
    const last = new Date(Date.UTC(year, month - 1 + months + 1, 0)).getUTCDate();

    return ReportPeriods.iso(Date.UTC(year, month - 1 + months, Math.min(day, last)));
  }

  // The last day of the month `months` months on from a day's.
  static monthEnd(date: string, months: number): string {
    const { year, month } = ReportPeriods.parts(date);

    return ReportPeriods.iso(Date.UTC(year, month + months, 0));
  }

  // The day before a day.
  static dayBefore(date: string): string {
    return ReportPeriods.iso(Date.parse(`${date}T00:00:00Z`) - DAY);
  }

  // The first day of the fiscal year a day falls in.
  static fiscalYearStart(date: string, yearStart: number): string {
    const { year, month } = ReportPeriods.parts(date);

    return ReportPeriods.iso(Date.UTC(year, month - 1 - (month - yearStart + 12) % 12, 1));
  }

  private static iso(time: number): string {
    return new Date(time).toISOString().slice(0, 10);
  }

  private static parts(date: string) {
    const [year, month, day] = date.split("-").map(Number);

    return { year: year ?? 0, month: month ?? 1, day: day ?? 1 };
  }
}
