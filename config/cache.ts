import { env } from "@hex-js/hex";

// The cache (H18), as Laravel's config/cache.php: values kept in the database's `cache` table unless another
// store is named — "array" keeps them in memory — and the rate limiter's counts with them.
export default {
  default: env("CACHE_STORE", "database"),
  stores: {
    database: { driver: "database", table: "cache", connection: null },
    array: { driver: "array" },
  },
  prefix: env("CACHE_PREFIX", ""),
  limiter: null,
};
