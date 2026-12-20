import { once } from "node:events";
import assert from "node:assert/strict";
import { createApp } from "../src/app.js";
import { fixture } from "../src/providers/fixture.js";
import { cards } from "../src/renderers/dashboard.js";
import { username } from "../src/activity.js";
import { leetcodeUsername } from "../src/leetcode.js";
import { leetcodeCards } from "../src/renderers/leetcode.js";

const routes = [
  ...Object.keys(cards).map((key) => key + "?username=" + username),
  ...Object.keys(leetcodeCards).map(
    (key) => key + "?username=" + leetcodeUsername,
  ),
];
const total = routes.length * 100;
const concurrency = 24;
const server = createApp(fixture, undefined, {
  requestsPerMinute: total,
}).listen(0, "127.0.0.1");
await once(server, "listening");
try {
  const address = server.address();
  assert(address && typeof address === "object");
  const api = "http://127.0.0.1:" + address.port + "/api/";
  const timings: number[] = [];
  let index = 0;
  const started = performance.now();
  await Promise.all(
    Array.from({ length: concurrency }, async () => {
      while (index < total) {
        const route = routes[index++ % routes.length];
        const time = performance.now();
        const response = await fetch(api + route, {
          signal: AbortSignal.timeout(10000),
        });
        const body = await response.text();
        assert.equal(response.status, 200);
        assert.match(
          response.headers.get("content-type") ?? "",
          /^image\/svg\+xml/,
        );
        assert(body.includes("DEMO · 19 DEC 2026") && body.endsWith("</svg>"));
        timings.push(performance.now() - time);
      }
    }),
  );
  const elapsed = performance.now() - started;
  assert.equal(timings.length, total);
  const limit = await fetch(api + "stats?username=" + username);
  await limit.text();
  assert.equal(limit.status, 429);
  const counts = await (await fetch(api + "metrics")).json();
  assert.equal(counts.errors, 0);
  assert.equal(counts.refresh, 3);
  assert.equal(counts.rejected, 1);
  timings.sort((a, b) => a - b);
  const percentile = (q: number) =>
    Number(timings[Math.ceil(q * total) - 1]!.toFixed(1));
  console.log(
    JSON.stringify({
      mode: "loopback-demo",
      total,
      concurrency,
      perSecond: Math.round((total * 1000) / elapsed),
      p50ms: percentile(0.5),
      p95ms: percentile(0.95),
      p99ms: percentile(0.99),
      counts,
    }),
  );
} finally {
  server.close();
  server.closeAllConnections();
}
