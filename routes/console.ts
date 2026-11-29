import type { Schedule } from "@hex-js/hex";

// What the app does on its own, and when (H30), as Laravel's routes/console.php: `npm run hex schedule:list` shows it, and it
// runs by `npm run hex schedule:run` every minute (a cron entry: `* * * * * cd /path/to/app && npm run hex schedule:run`), or
// `npm run hex schedule:work`, a process of its own. Times are in `app.timezone` (APP_TIMEZONE, UTC unless set).
export default function(schedule: Schedule) {
  // `onOneServer()`: with several servers each running the schedule, one of them clears the tokens, not all (H35).
  schedule.command("auth:clear-resets").everyFifteenMinutes().onOneServer();

  // The database, dumped every night at 02:00 (the schedule's time zone, APP_TIMEZONE) and kept for BACKUP_KEEP days; `withoutOverlapping()` if a dump runs into the next night (H42).
  schedule.command("backup:run").dailyAt("02:00").onOneServer().withoutOverlapping(180);
}
