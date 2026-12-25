/**
 * Exact rolling window for one Node process. Each key has a timestamp queue.
 * No awaits between checking the count and adding the current request.
 *
 * @param {{limit:number,windowMs:number,now?:()=>number,maxKeys?:number}} options
 */
export function createSlidingWindow({
  limit,
  windowMs,
  now = Date.now,
  maxKeys = 10000,
}) {
  if (
    ![limit, windowMs, maxKeys].every((n) => Number.isSafeInteger(n) && n > 0)
  ) {
    throw new RangeError(
      "Use positive integers for limit, windowMs and maxKeys",
    );
  }
  const queues = new Map();

  function allow(key) {
    const time = now();
    const cutoff = time - windowMs;
    // Insertion order is the time of the last accepted request. Remove idle
    // clients from the front while they are expired. No per-IP timers.
    for (const [id, queue] of queues) {
      if (queue.times.at(-1) > cutoff) break;
      queues.delete(id);
    }

    const current = queues.get(key);
    if (!current && queues.size >= maxKeys) {
      return {
        allowed: false,
        remaining: 0,
        retryMs: queues.values().next().value.times.at(-1) - cutoff,
      };
    }
    const queue = current ?? { times: [], head: 0 };
    while (queue.head < queue.times.length && queue.times[queue.head] <= cutoff)
      queue.head++;
    const count = queue.times.length - queue.head;
    if (count >= limit) {
      return {
        allowed: false,
        remaining: 0,
        retryMs: queue.times[queue.head] - cutoff,
      };
    }

    // Advancing the head instead of Array.shift() keeps the amortized cost O(1).
    if (queue.head > 0 && queue.head * 2 >= queue.times.length) {
      queue.times = queue.times.slice(queue.head);
      queue.head = 0;
    }
    queue.times.push(time);
    queues.delete(key);
    queues.set(key, queue);
    return { allowed: true, remaining: limit - count - 1, retryMs: 0 };
  }
  return { allow };
}

/**
 * @param {Parameters<typeof createSlidingWindow>[0]} options
 * @returns {import('express').RequestHandler}
 */
export function slidingWindowRateLimiter(options) {
  const window = createSlidingWindow(options);
  return (req, res, next) => {
    const result = window.allow(
      req.ip ?? req.socket.remoteAddress ?? "unknown",
    );
    res.set("RateLimit-Limit", String(options.limit));
    res.set("RateLimit-Remaining", String(result.remaining));
    if (!result.allowed) {
      res.set(
        "Retry-After",
        String(Math.max(1, Math.ceil(result.retryMs / 1000))),
      );
      res.status(429).json({ error: "Too many requests. Try again shortly." });
      return;
    }
    next();
  };
}
