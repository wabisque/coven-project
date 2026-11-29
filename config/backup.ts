import { env } from "@hex-js/hex";

// Backups (H42): `npm run hex backup:run` dumps the database with mysqldump — compressed, checked, the newest BACKUP_KEEP kept in `path` — and routes/console.ts runs it every night.
// The dumps are on this machine: copy them off it (deploy/README.md: rsync or rclone), as a disk that fails takes the books and their backups with it. `backup:restore` loads one back.
export default {
  path: env("BACKUP_PATH", "storage/backups"),
  keep: env("BACKUP_KEEP", 14),
};
