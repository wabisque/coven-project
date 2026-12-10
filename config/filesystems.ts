import { env } from "@coven-js/coven";

// Where files are kept, as Laravel's config/filesystems.php: the disk `Storage` and `file.store()` use unless another is named, and each disk. `local` is storage/app, on this server and
// **private — nothing serves it**: a file reaches a user only through a route of yours that has checked they may have it (`return Storage.download(student.photo_path)`). Paths are relative to
// the disk. Back up storage/app: it holds what users uploaded, which the database doesn't. Or keep files off the server, in a bucket: FILESYSTEM_DISK=s3 and the AWS_ keys in `.env`.
export default {
  default: env("FILESYSTEM_DISK", "local"),
  disks: {
    local: { driver: "local", root: "storage/app" },
    // A bucket on S3, or on MinIO, Cloudflare R2, DigitalOcean Spaces or Backblaze B2 (AWS_ENDPOINT is theirs: https://…). Made only when it's asked for (FILESYSTEM_DISK=s3, or `Storage.disk("s3")`), so
    // these may be empty until then. Keep the bucket private, as storage/app is: files go back to a user through a route of yours. The key needs s3:GetObject, PutObject, DeleteObject, ListBucket and AbortMultipartUpload.
    s3: {
      driver: "s3",
      bucket: env("AWS_BUCKET", ""),
      region: env("AWS_DEFAULT_REGION", "us-east-1"),
      key: env("AWS_ACCESS_KEY_ID", ""),
      secret: env("AWS_SECRET_ACCESS_KEY", ""),
      endpoint: env("AWS_ENDPOINT", ""),
    },
  },
};
