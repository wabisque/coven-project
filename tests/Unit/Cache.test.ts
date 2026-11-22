import assert from "node:assert/strict";
import { test } from "node:test";
import { Cache, DB, RateLimiter } from "@hex-js/hex";
import { useDatabase } from "@hex-js/testing";
import { createApp } from "#bootstrap/app";

// The cache and the rate limiter (H18), on the test database's `cache` table: each test rolled back after it.
useDatabase(createApp());

test("remember(): worked out once, then read from the cache table", async () => {
  let worked = 0;
  const totals = () => Cache.remember("dashboard:1", 600, () => {
    worked++;
    return { income: 1200_00 };
  });

  assert.deepEqual(await totals(), { income: 1200_00 });
  assert.deepEqual(await totals(), { income: 1200_00 });
  assert.equal(worked, 1);
  assert.equal(await DB.table("cache").where("key", "dashboard:1").count(), 1);
});

test("the rate limiter counts in it: five tries, then none for a minute", async () => {
  for(let attempt = 0; attempt < 5; attempt++)
    await RateLimiter.hit("ama@mensah.test|127.0.0.1");

  assert.equal(await RateLimiter.tooManyAttempts("ama@mensah.test|127.0.0.1", 5), true);
  assert.ok(await RateLimiter.availableIn("ama@mensah.test|127.0.0.1") > 55);
});
