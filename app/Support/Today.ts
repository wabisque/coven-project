// The day it is, as "2026-11-02": what a lock date can't pass, and what a journal form starts from. Tests set it, as
// Laravel's `Carbon::setTestNow()` does, so what depends on the day doesn't change under them.
export default class Today {
  private static fixed: string | null = null;

  // The day, in UTC.
  static date(): string {
    return Today.fixed ?? new Date().toISOString().slice(0, 10);
  }

  // Holds the day still; `set(null)` lets it pass again.
  static set(day: string | null): void {
    Today.fixed = day;
  }
}
