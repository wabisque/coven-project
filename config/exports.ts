import { env } from "@hex-js/hex";

// Files the API makes (reports as csv, xlsx and pdf; H43, H45). Each is laid out on a thread of its own, so the API answers others while it's made; these say how many at a time, and how long
// and how much memory one may have before it's stopped and the person asked to choose less. A PDF of 20,000 rows wants about 1 GB; one of 25,000 (the most `MOST_PDF_ROWS` allows) 1.2 GB,
// so 1536 MB leaves room — and two at a time on a server with 4 GB or more. nginx gives a request 120 seconds, so the time is shorter.
export default {
  workers: env("EXPORT_WORKERS", 2),
  timeout: env("EXPORT_TIMEOUT", 90_000),
  memory: env("EXPORT_MEMORY", 1536),
};
