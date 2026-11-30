// A date as the day it's on, `2026-11-29`, as the resources write them.
export function day(date: Date) {
  return date.toISOString().slice(0, 10);
}
