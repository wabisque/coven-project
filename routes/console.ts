import type { Schedule } from "@hex-js/hex";

// What the app does on its own, and when (H30), as Laravel's routes/console.php: `npm run hex schedule:list` shows it, and it
// runs by `npm run hex schedule:run` every minute (a cron entry: `* * * * * cd /path/to/app && npm run hex schedule:run`), or
// `npm run hex schedule:work`, a process of its own. Times are in `app.timezone` (APP_TIMEZONE, UTC unless set).
export default function(schedule: Schedule) {
  schedule.command("auth:clear-resets").everyFifteenMinutes();
}
