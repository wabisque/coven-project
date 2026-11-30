import { env } from "@coven-js/coven";

// Backups `npm run coven backup:run` dumps the database with mysqldump — compressed, checked, the newest BACKUP_KEEP kept in `path` — and routes/console.ts runs it every night.
// The dumps are on this machine: copy them off it (rsync or rclone to another machine, or a bucket), as a disk that fails takes the data and its backups with it. `backup:restore` loads one back.
export default {
  path: env("BACKUP_PATH", "storage/backups"),
  keep: env("BACKUP_KEEP", 14),
};
