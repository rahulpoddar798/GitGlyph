import type { RequestHandler } from "express";
import type { ServiceEvent } from "./reliability.js";
import { randomUUID } from "node:crypto";

export type Options = {
  hosted?: boolean;
  requestsPerMinute?: number;
  log?: (record: Record<string, unknown>) => void;
};

export function monitor(
  now: () => Date,
  { requestsPerMinute = 120, log, hosted }: Options,
) {
  const counts = {
    requests: 0,
    rejected: 0,
    errors: 0,
    stale: 0,
    hit: 0,
    joined: 0,
    refresh: 0,
    failure: 0,
    retry: 0,
    limited: 0,
    cooldown: 0,
  };
  const observe = (event: ServiceEvent) => {
    counts[event]++;
  };
  const track: RequestHandler = (req, res, next) => {
    const start = performance.now();
    const id = randomUUID();
    res.set("X-Request-ID", id);
    res.on("finish", () => {
      counts.requests++;
      if (res.statusCode >= 500) counts.errors++;
      if (res.locals.state === "stale") counts.stale++;
      // Only server-controlled fields. Unknown URLs, query strings, headers
      // and upstream error text must never become log fields.
      log?.({
        event: "response",
        time: now().toISOString(),
        id,
        route: req.route?.path ?? "unmatched",
        status: res.statusCode,
        state: res.locals.state ?? null,
        ms: Math.round(performance.now() - start),
      });
    });
    next();
  };
  // Only the Vercel entry point accepts the platform-supplied address.
  const buckets = new Map<string, number>();
  let reset = 0;
  const limit: RequestHandler = (req, res, next) => {
    const time = +now();
    if (time >= reset) {
      buckets.clear();
      reset = time + 60_000;
    }
    const address =
      (hosted ? req.get("x-real-ip") : undefined) ??
      req.socket.remoteAddress ??
      "unknown";
    const key =
      buckets.has(address) || buckets.size < 4096 ? address : "overflow";
    const used = buckets.get(key) ?? 0;
    if (used >= requestsPerMinute) {
      counts.rejected++;
      res.set("Retry-After", String(Math.ceil((reset - time) / 1000)));
      res.status(429).json({ error: "Request limit reached" });
      return;
    }
    buckets.set(key, used + 1);
    next();
  };
  const metrics: RequestHandler = (req, res) => {
    const address = req.socket.remoteAddress ?? "";
    if (!["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(address)) {
      res.sendStatus(404);
      return;
    }
    res.json(counts);
  };
  return { track, limit, metrics, observe };
}
