import type { Schedule } from "@coven-js/coven";

// What the app does on its own, and when, as Laravel's routes/console.php: `node coven schedule:list` shows it, and it runs by `node coven schedule:run` every minute (a cron entry:
// `* * * * * cd /path/to/app && node coven schedule:run`), or `node coven schedule:work`, a process of its own. Times are in `app.timezone` (APP_TIMEZONE, UTC unless set).
export default function(schedule: Schedule) {
  // Nothing is scheduled yet: add what the app does on its own here, as `schedule.command("some:command").daily();` — and remove this line, which only uses `schedule` until you do.
  void schedule;

  // @coven:schedule
}
