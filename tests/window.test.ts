import { expect, test } from "vitest";
import express from "express";
import request from "supertest";
import {
  createSlidingWindow,
  slidingWindowRateLimiter,
} from "../server/slidingWindowRateLimiter.js";

test("rolling window expires each request separately, even over a minute boundary", () => {
  let now = 59000;
  const window = createSlidingWindow({
    limit: 2,
    windowMs: 60000,
    now: () => now,
  });
  expect(window.allow("a").remaining).toBe(1);
  now = 59999;
  expect(window.allow("a").remaining).toBe(0);
  now = 60000;
  expect(window.allow("a").retryMs).toBe(59000);
  expect(window.allow("b").allowed).toBe(true);
  now = 119000;
  expect(window.allow("a").allowed).toBe(true);
  expect(window.allow("a").retryMs).toBe(999);
});
test("reclaims idle clients without evicting active ones", () => {
  let now = 0;
  const window = createSlidingWindow({
    limit: 2,
    windowMs: 100,
    maxKeys: 2,
    now: () => now,
  });
  window.allow("a");
  window.allow("b");
  now = 70;
  window.allow("a");
  expect(window.allow("c").allowed).toBe(false);
  now = 100;
  expect(window.allow("c").allowed).toBe(true);
  expect(window.allow("a").remaining).toBe(0);
});
test("parallel requests in a single millisecond share an exact quota", async () => {
  const app = express();
  app.use(
    slidingWindowRateLimiter({ limit: 5, windowMs: 1200, now: () => 123 }),
  );
  app.get("/", (_, res) => {
    res.sendStatus(200);
  });
  const results = await Promise.all(
    Array.from({ length: 12 }, () => request(app).get("/")),
  );
  expect(results.filter((r) => r.status === 200)).toHaveLength(5);
  const denied = results.filter((r) => r.status === 429);
  expect(denied).toHaveLength(7);
  expect(denied.every((r) => r.headers["retry-after"] === "2")).toBe(true);
});
