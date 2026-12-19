import { it, expect, vi } from "vitest";
import request from "supertest";
import { createApp } from "../src/app.js";
import { createGuard, classifyFailure } from "../src/reliability.js";
import { ProviderError, username } from "../src/activity.js";
import { fixture } from "../src/providers/fixture.js";
import { createService } from "../src/service.js";
import { github } from "../src/providers/github.js";
const endpoint = "/api/stats?username=" + username;
const start = new Date("2026-12-19T23:59:55Z");

it("caps cache headers at midnight, throttles before loading, and resets the window", async () => {
  let now = start;
  const provider = { ...fixture, load: vi.fn(fixture.load) };
  const app = createApp(provider, () => now, { requestsPerMinute: 1 });
  await request(app)
    .get(endpoint)
    .expect("Cache-Control", "public, max-age=5")
    .expect("X-Content-Type-Options", "nosniff")
    .expect("Content-Security-Policy", /default-src 'none'/)
    .expect(200);
  now = new Date(+start + 6000);
  await request(app)
    .get(endpoint)
    .set("X-Forwarded-For", "192.0.2.1")
    .expect(429)
    .expect("Retry-After", "54")
    .expect("Cache-Control", "no-store");
  expect(provider.load).toHaveBeenCalledTimes(1);
  await request(app).get("/api/health").expect(200);
  const counters = await request(app).get("/api/metrics").expect(200);
  expect(counters.body).toMatchObject({ rejected: 1, errors: 0 });
  now = new Date(+start + 60000);
  await request(app).get(endpoint).expect(200);
  expect(provider.load).toHaveBeenCalledTimes(2);
});

it("keeps input, secrets and exception text out of logs, errors and metrics", async () => {
  const log = vi.fn();
  const app = createApp(
    {
      ...fixture,
      load: async () => {
        throw new Error("private-string");
      },
    },
    () => start,
    { log },
  );
  await request(app).get("/private-string?debug=private-string").expect(404);
  await request(app)
    .get(endpoint + "&private-string=x")
    .expect(400);
  await request(app)
    .get("/" + "x".repeat(513))
    .expect(414);
  const res = await request(app)
    .get(endpoint)
    .set("Authorization", "Bearer private-string")
    .set("X-Request-ID", "private-string")
    .expect(500);
  const metrics = await request(app).get("/api/metrics").expect(200);
  expect(metrics.body).toMatchObject({ failure: 1, errors: 1 });
  expect(
    JSON.stringify([log.mock.calls, res.body.toString(), metrics.body]),
  ).not.toContain("private-string");
  expect(log).toHaveBeenCalledWith(
    expect.objectContaining({
      state: "unavailable",
      status: 500,
      route: "/api/stats",
      id: res.headers["x-request-id"],
    }),
  );
});

it("shares one jittered retry among simultaneous callers", async () => {
  const observe = vi.fn();
  const load = vi
    .fn(fixture.load)
    .mockRejectedValueOnce(new ProviderError(true, "transport"));
  const service = createService({ ...fixture, load }, () => start, observe);
  const result = await Promise.all(Array.from({ length: 20 }, () => service()));
  expect(result.every((card) => card === result[0])).toBe(true);
  expect(load).toHaveBeenCalledTimes(2);
  expect(
    observe.mock.calls.filter(([event]) => event === "retry"),
  ).toHaveLength(1);
  expect(
    observe.mock.calls.filter(([event]) => event === "joined"),
  ).toHaveLength(19);
});
it("bounds delays and avoids retrying slow, permanent or malformed responses", async () => {
  let now = start;
  const sleep = vi.fn(async (_ms: number) => {});
  const run = createGuard(() => now, vi.fn(), sleep);
  const load = vi.fn(async () => {
    throw new ProviderError(true, "transport");
  });
  await expect(run(load)).rejects.toThrow(ProviderError);
  expect(load).toHaveBeenCalledTimes(2);
  expect(sleep.mock.calls[0]![0]).toBeGreaterThanOrEqual(100);
  expect(sleep.mock.calls[0]![0]).toBeLessThanOrEqual(300);
  for (const failure of [new ProviderError(false), new ProviderError(true)]) {
    await expect(
      run(async () => {
        throw failure;
      }),
    ).rejects.toThrow(ProviderError);
  }
  await expect(
    run(async () => {
      now = new Date(+start + 5000);
      throw new ProviderError(true, "transport");
    }),
  ).rejects.toThrow(ProviderError);
  expect(sleep).toHaveBeenCalledTimes(1);
});
it("respects quota reset times and Retry-After", () => {
  const headers = new Headers({
    "retry-after": "20",
    "x-ratelimit-remaining": "0",
    "x-ratelimit-reset": String(+start / 1000 + 45),
  });
  expect(classifyFailure({ status: 403, headers }, +start).retryAfterMs).toBe(
    45000,
  );
  expect(
    classifyFailure(
      {
        status: 429,
        headers: new Headers({
          "retry-after": new Date(+start + 25000).toUTCString(),
        }),
      },
      +start,
    ).retryAfterMs,
  ).toBe(25000);
  expect(classifyFailure(new Response(null, { status: 503 })).reason).toBe(
    "transport",
  );
  expect(classifyFailure(new Response(null, { status: 401 })).transient).toBe(
    false,
  );
});
it.each([200, 429])(
  "applies a shared cooldown even with no snapshot, HTTP %s",
  async (status) => {
    let now = start;
    const fetcher = vi.fn<typeof fetch>(async () =>
      Response.json(
        { errors: [{ type: "RATE_LIMITED" }] },
        { status, headers: { "x-oauth-scopes": "", "retry-after": "12" } },
      ),
    );
    const app = createApp(github("test", fetcher), () => now);
    await request(app).get(endpoint).expect(503).expect("Retry-After", "12");
    now = new Date(+start + 4000);
    await request(app)
      .get("/api/dashboard?username=" + username)
      .expect(503)
      .expect("Retry-After", "8");
    expect(fetcher).toHaveBeenCalledTimes(1);
    now = new Date(+start + 12000);
    await request(app).get(endpoint).expect(503);
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect((await request(app).get("/api/metrics")).body).toMatchObject({
      limited: 2,
      cooldown: 1,
      errors: 3,
    });
  },
);
