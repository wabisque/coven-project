import { env } from "@coven-js/coven";

// Where files are kept, as Laravel's config/filesystems.php: the disk `Storage` and `file.store()` use unless another is named, and each disk. `local` is storage/app, on this server and
// **private — nothing serves it**: a file reaches a user only through a route of yours that has checked they may have it (`return Storage.download(student.photo_path)`). Paths are relative to
// the disk; another place (S3) is a driver added with `Storage.extend()` and a disk here that names it. Back up storage/app: it holds what users uploaded, which the database doesn't.
export default {
  default: env("FILESYSTEM_DISK", "local"),
  disks: {
    local: { driver: "local", root: "storage/app" },
  },
};
