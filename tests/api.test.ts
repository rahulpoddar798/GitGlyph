import { expect, it, vi } from "vitest";
import request from "supertest";
import { createApp } from "../src/app.js";
import { fixture } from "../src/providers/fixture.js";
import { github, liveProvider } from "../src/providers/github.js";
import { createService, ttlMs } from "../src/service.js";
import { username, yearDates, dayMs } from "../src/activity.js";

const url = "/api/stats?username=" + username;
const start = new Date("2026-12-19T11:00:00Z");
const publicHeaders = { "x-oauth-scopes": "" };
function publicResponse(body: unknown) {
  return Response.json(body, { headers: publicHeaders });
}

it.each([null, "repo"])(
  "refuses unverified or private access (%s) even with a last-good snapshot",
  async (scope) => {
    let clock = start;
    const headers: HeadersInit =
      scope === null ? {} : { "x-oauth-scopes": scope };
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(publicResponse(sample()))
      .mockResolvedValueOnce(Response.json(sample(), { headers }))
      .mockRejectedValueOnce(new Error("offline"));
    const app = createApp(github("test", fetcher), () => clock);
    await request(app).get(url).expect(200);
    clock = new Date(+start + ttlMs);
    await request(app).get(url).expect(502).expect("Cache-Control", "no-store");
    await request(app).get(url).expect(503);
  },
);
function sample() {
  const dates = yearDates(start);
  const weeks = [];
  for (let i = 0; i < dates.length;) {
    const n = 7 - new Date(dates[i]!).getUTCDay();
    weeks.push({
      contributionDays: dates
        .slice(i, i + n)
        .map((date) => ({ date, contributionCount: 1 })),
    });
    i += n;
  }
  return {
    data: {
      user: {
        id: "account",
        createdAt: "2024-09-04T03:22:57Z",
        repositories: { totalCount: 5 },
        contributionsCollection: {
          restrictedContributionsCount: 0,
          totalCommitContributions: 100,
          contributionCalendar: { weeks, totalContributions: 365 },
        },
      },
      search: { issueCount: 12 },
    },
  };
}
const svg = (res: request.Response) => (res.body as Buffer).toString("utf8");

it("limits installation token handling to the publishing job and verifies public counts", async () => {
  const env = {
    GITHUB_AUTH: "actions",
    GITHUB_ACTIONS: "true",
    GITHUB_REPOSITORY: "rahulpoddar798/GitGlyph",
    GITHUB_REF: "refs/heads/main",
  };
  expect(() => liveProvider({ ...env, GITHUB_ACTIONS: "false" })).toThrow();
  expect(() =>
    liveProvider({ ...env, GITHUB_REF: "refs/heads/topic" }),
  ).toThrow();
  expect(() =>
    liveProvider({ ...env, GITHUB_REPOSITORY: "other/repo" }),
  ).toThrow();
  expect(liveProvider(env).mode).toBe("live");
  const verify = vi.fn(
    async (days: import("../src/activity.js").Day[]) => days,
  );
  const fetcher = async () => Response.json(sample());
  await github("test", fetcher, 5000, verify, "actions").load(username, start);
  expect(verify).toHaveBeenCalledOnce();
  await expect(
    github("test", fetcher, 5000, undefined, "actions").load(username, start),
  ).rejects.toMatchObject({ transient: false });
});

it("requires signed-out verification for the production read token, including when OAuth headers are absent", async () => {
  const verify = vi.fn(
    async (days: import("../src/activity.js").Day[]) => days,
  );
  const fetcher = vi.fn(async () => Response.json(sample()));
  await github("test", fetcher, 5000, verify, "public-read").load(
    username,
    start,
  );
  expect(verify).toHaveBeenCalledOnce();
  await expect(
    github("test", fetcher, 5000, undefined, "public-read").load(
      username,
      start,
    ),
  ).rejects.toMatchObject({ transient: false });
  const scoped = async () =>
    Response.json(sample(), { headers: { "x-oauth-scopes": "repo" } });
  await expect(
    github("test", scoped, 5000, verify, "public-read").load(username, start),
  ).rejects.toMatchObject({ transient: false });
  expect(verify).toHaveBeenCalledOnce();
});

it("requires anonymous verification for shared public counts without accepting scoped tokens", async () => {
  const data = sample();
  data.data.user.contributionsCollection.restrictedContributionsCount = 2;
  const verify = vi.fn(
    async (days: import("../src/activity.js").Day[]) => days,
  );
  const sdk = github("test", async () => publicResponse(data), 5000, verify);
  expect((await sdk.load(username, start)).days.length).toBe(365);
  expect(verify).toHaveBeenCalledTimes(1);
  const scoped = github(
    "test",
    async () => Response.json(data, { headers: { "x-oauth-scopes": "repo" } }),
    5000,
    verify,
  );
  await expect(scoped.load(username, start)).rejects.toMatchObject({
    transient: false,
  });
  expect(verify).toHaveBeenCalledTimes(1);
});

it("serves health and demo without credentials or GitHub", async () => {
  const app = createApp(fixture, () => start);
  await request(app)
    .get("/api/health")
    .expect(200, { status: "ok", mode: "demo" })
    .expect("Cache-Control", "no-store");
  const res = await request(app)
    .get(url)
    .expect(200)
    .expect("Content-Type", /image\/svg\+xml/)
    .expect("Cache-Control", "public, max-age=900");
  expect(svg(res)).toContain("DEMO · 19 DEC 2026");
  expect(svg(res)).toContain(">148</text>");
});

it("rejects bad input and unsupported users before any upstream call", async () => {
  const fetcher = vi.fn<typeof fetch>();
  const app = createApp(github("test", fetcher));
  for (const query of [
    "",
    "?username=",
    "?username=foo--bar",
    "?username=a&username=b",
    "?username=%3Cscript%3E",
    "?username=" + "a".repeat(40),
    "?username[]=a",
    "?username=" + username + "&extra=1",
  ])
    await request(app)
      .get("/api/stats" + query)
      .expect(400);
  await request(app).get("/api/stats?username=someone").expect(404);
  expect(fetcher).not.toHaveBeenCalled();
});

it("coalesces concurrent reads and refreshes exactly at expiry", async () => {
  let clock = start;
  const fetcher = vi.fn<typeof fetch>(async () => publicResponse(sample()));
  const get = createService(github("test", fetcher), () => clock);
  const cards = await Promise.all(Array.from({ length: 12 }, () => get()));
  expect(cards.every((c) => c === cards[0])).toBe(true);
  clock = new Date(+start + ttlMs - 1);
  expect((await get()).stats).toMatchObject({
    contributions: 365,
    commits: 100,
    repositories: 5,
    pullRequests: 12,
  });
  expect(fetcher).toHaveBeenCalledTimes(1);
  const [target, options] = fetcher.mock.calls[0]!;
  expect(target).toBe("https://api.github.com/graphql");
  expect(options?.headers).toMatchObject({ Authorization: "Bearer test" });
  expect(JSON.parse(String(options?.body)).variables).toEqual({
    login: username,
    from: "2025-12-20T00:00:00Z",
    to: start.toISOString(),
    prs: "is:pr is:public author:" + username,
  });
  clock = new Date(+start + ttlMs);
  await get();
  expect(fetcher).toHaveBeenCalledTimes(2);
});

it("dates the last good snapshot on a rate limit and recovers without caching the error", async () => {
  let clock = start;
  const fetcher = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(publicResponse(sample()))
    .mockResolvedValueOnce(
      new Response(null, {
        status: 403,
        headers: { "x-ratelimit-remaining": "0" },
      }),
    )
    .mockResolvedValueOnce(publicResponse(sample()));
  const app = createApp(github("test", fetcher), () => clock);
  expect(svg(await request(app).get(url).expect(200))).toContain(
    "LIVE · 2026-12-19 11:00 UTC",
  );
  clock = new Date(+start + ttlMs);
  const stale = await request(app)
    .get(url)
    .expect(200)
    .expect("Cache-Control", "no-store");
  expect(svg(stale)).toContain("STALE · 2026-12-19 11:00 UTC");
  expect(svg(stale)).toContain(">365</text>");
  clock = new Date(+start + ttlMs + 59999);
  expect(svg(await request(app).get(url).expect(200))).toContain("STALE");
  expect(fetcher).toHaveBeenCalledTimes(2);
  clock = new Date(+start + ttlMs + 60000);
  expect(svg(await request(app).get(url).expect(200))).toContain(
    "LIVE · 2026-12-19 11:16 UTC",
  );
});

it("drops stale results after 24 hours", async () => {
  let clock = start;
  const fetcher = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(publicResponse(sample()))
    .mockRejectedValue(new Error("offline"));
  const app = createApp(github("test", fetcher), () => clock);
  await request(app).get(url).expect(200);
  clock = new Date(+start + dayMs);
  await request(app).get(url).expect(503).expect("Cache-Control", "no-store");
});

it.each([
  "partial",
  "duplicate",
  "bad total",
  "negative",
  "errors",
  "null",
  "rate",
  "timeout",
  "invalid json",
  "network",
])("fails honestly on cold %s", async (problem) => {
  const mock: typeof fetch = async (_input, options) => {
    const payload = sample();
    const calendar =
      payload.data.user.contributionsCollection.contributionCalendar;
    switch (problem) {
      case "partial":
        calendar.weeks.pop();
        break;
      case "duplicate":
        calendar.weeks[1]!.contributionDays[0]!.date =
          calendar.weeks[0]!.contributionDays[0]!.date;
        break;
      case "bad total":
        calendar.totalContributions++;
        break;
      case "negative":
        calendar.weeks[0]!.contributionDays[0]!.contributionCount = -1;
        break;
      case "errors":
        return publicResponse({
          ...payload,
          errors: [{ type: "RATE_LIMITED", message: "secret-value" }],
        });
      case "null":
        return publicResponse({ data: { user: null } });
      case "rate":
        return new Response(null, { status: 429 });
      case "timeout":
        return new Promise((_, reject) =>
          options!.signal!.addEventListener("abort", () =>
            reject(Error("timeout")),
          ),
        );
      case "invalid json":
        return new Response("{", { headers: publicHeaders });
      case "network":
        throw Error("secret-value");
    }
    return publicResponse(payload);
  };
  const app = createApp(github("secret-value", mock, 10), () => start);
  const res = await request(app)
    .get(url)
    .expect(503)
    .expect("Cache-Control", "no-store")
    .expect("Content-Type", /svg/);
  expect(svg(res)).toContain("unavailable");
  expect(svg(res)).not.toMatch(/secret-value|DEMO|>148<|LIVE/);
});

it("does not switch to demo on missing credentials or expose restricted results", async () => {
  const data = sample();
  data.data.user.contributionsCollection.restrictedContributionsCount = 5;
  const fetcher = vi.fn<typeof fetch>(async () => publicResponse(data));
  await request(createApp(github("", fetcher)))
    .get(url)
    .expect(502);
  expect(fetcher).not.toHaveBeenCalled();
  await request(createApp(github("test", fetcher), () => start))
    .get(url)
    .expect(502);
});
