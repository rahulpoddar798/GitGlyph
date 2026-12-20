import { expect, it, vi } from "vitest";
import request from "supertest";
import { editor } from "../scripts/leetcode.js";
import { createApp } from "../src/app.js";
import { dayMs } from "../src/activity.js";
import { leetcodeUsername } from "../src/leetcode.js";
import {
  createLeetcodeService,
  liveRefreshMs,
} from "../src/leetcode-service.js";
import { fixture } from "../src/providers/fixture.js";
import { leetcodeLive } from "../src/providers/leetcode-live.js";

const start = new Date("2026-12-19T23:55:00Z");
const levels = "/api/leetcode?username=" + leetcodeUsername;
const practice = "/api/practice?username=" + leetcodeUsername;
const identity = {
  status: "success",
  platform: "leetcode",
  username: leetcodeUsername,
};
const input = {
  ...identity,
  data: { totalSolved: 18, byDifficulty: { easy: 5, medium: 10, hard: 3 } },
  submissionCalendar: {
    [Date.parse("2025-12-19") / 1000]: 100,
    [Date.parse("2026-01-01") / 1000]: 4,
    [Date.parse("2026-12-18") / 1000]: 2,
    [Date.parse("2026-12-19") / 1000]: 3,
  },
};
const statsUrl =
  "https://leetcode-stats.tashif.codes/" + leetcodeUsername + "/stats";
const awards = {
  ...identity,
  data: {
    list: [
      { name: "100 Days Badge 2026" },
      { name: "50 Days Badge 2025" },
      { name: "not a badge" },
    ],
  },
};
const contest = {
  contestRanking: { rating: 1534.9, attendedContestsCount: 2 },
  contestHistory: [{ attended: true }, { attended: true }],
};
function api(
  stats: () => Response,
  optional: (url: string) => Response = (url) =>
    Response.json(url.endsWith("/badges") ? awards : contest),
) {
  return vi.fn<typeof fetch>(async (url) =>
    url === statsUrl ? stats() : optional(String(url)),
  );
}

it("coalesces both cards and refreshes after 15 minutes on the next visit, even across midnight", async () => {
  let now = start;
  let added = 0;
  const read = api(() =>
    Response.json({
      ...input,
      data: {
        totalSolved: 18 + added,
        byDifficulty: { easy: 5, medium: 10 + added, hard: 3 },
      },
    }),
  );
  const app = editor(undefined, leetcodeLive(read), () => now);
  const get = (path: string) =>
    request(app).get(path).set("Host", "127.0.0.1:3001");
  await get("/").expect(200, /LeetCode activity/);
  await get("/?username=Lee_2").expect(200, /api\/practice\?username=Lee_2/);
  await get("/?username=%3Cscript%3E").expect(400);
  await get("/tracker.js").expect(200, /loadCard/);
  await get(levels + "&url=bad").expect(400);
  await get("/api/practice?username=bad%2Fpath").expect(400);
  expect(read).not.toHaveBeenCalled();
  const [first, second] = await Promise.all([
    get(levels)
      .expect(200)
      .expect("X-GitGlyph-Source", "leetcode-live")
      .expect("X-GitGlyph-State", "live")
      .expect("X-GitGlyph-Refresh-At", "2026-12-20T00:10:00.000Z"),
    get(practice).expect(200),
  ]);
  expect(first!.body.toString()).toContain(">18</text>");
  expect(first!.body.toString()).toContain("LIVE · 2026-12-19 23:55 UTC");
  const xml = second!.body.toString();
  for (const label of ["9", "3", "2 days", "1,535", "100 Days"])
    expect(xml).toContain(">" + label + "</text>");
  expect(xml).not.toMatch(/50 Days|DEMO|not a badge/);
  expect(read).toHaveBeenCalledTimes(3);
  for (const [url, init] of read.mock.calls) {
    expect([
      statsUrl,
      statsUrl.replace("/stats", "/badges"),
      "https://leetpulse-api.vercel.app/api/leetcode/contest/" +
        leetcodeUsername,
    ]).toContain(url);
    expect(init).toMatchObject({
      credentials: "omit",
      redirect: "error",
      signal: expect.any(AbortSignal),
    });
    expect(init?.headers).toBeUndefined();
  }
  added = 1;
  now = new Date(+start + liveRefreshMs - 1);
  expect((await get(levels)).body.toString()).toContain(">18</text>");
  now = new Date(+now + 1);
  expect(read).toHaveBeenCalledTimes(3);
  expect((await get(levels)).body.toString()).toContain(">19</text>");
  expect(read).toHaveBeenCalledTimes(6);
});

it("routes each live handle independently and drops another account's badges", async () => {
  let now = start;
  const read = vi.fn<typeof fetch>(async (url) => {
    const path = new URL(String(url)).pathname;
    if (path.endsWith("/badges")) return Response.json(awards);
    if (path.includes("/contest/")) return Response.json(contest);
    const login = path.split("/")[1]!;
    const easy = login === "Alpha_1" ? 33 : 66;
    return Response.json({
      ...input,
      username: now === start ? login : "wrong",
      data: { totalSolved: easy, byDifficulty: { easy, medium: 0, hard: 0 } },
    });
  });
  const app = request(
    createApp(fixture, () => now, {
      hosted: true,
      leetcode: leetcodeLive(read),
    }),
  );
  const url = (name: string) => "/api/leetcode?username=" + name;
  const [a, b, practice] = await Promise.all([
    app.get(url("Alpha_1")).expect(200),
    app.get(url("Beta-2")).expect(200),
    app.get("/api/practice?username=Alpha_1").expect(200),
  ]);
  expect(a.body.toString()).toMatch(/@Alpha_1<.*>33<\/text>/);
  expect(b.body.toString()).toMatch(/@Beta-2<.*>66<\/text>/);
  expect(practice.body.toString()).not.toMatch(/100 Days/);
  expect(read).toHaveBeenCalledTimes(6);
  expect(read.mock.calls.map(([url]) => String(url))).toContain(
    "https://leetpulse-api.vercel.app/api/leetcode/contest/Beta-2",
  );
  now = new Date(+now + liveRefreshMs);
  const stale = await app
    .get(url("Alpha_1"))
    .expect("X-GitGlyph-State", "stale");
  expect(stale.body.toString()).toContain(">33</text>");
  await app.get(url("Gamma")).expect(503);
});

it("does not promote a contest history score or demo rating to a current rating", async () => {
  const read = api(
    () => Response.json(input),
    (url) =>
      url.endsWith("/badges")
        ? new Response(null, { status: 503 })
        : Response.json({
            contestRanking: null,
            contestHistory: [
              { attended: true, rating: 1500 },
              { attended: false },
            ],
          }),
  );
  const card = await createLeetcodeService(leetcodeLive(read), () => start)();
  expect(card.stats.contest).toEqual({ rating: null, attended: 1 });
  expect(card.stats.badges).toBeUndefined();
  expect(card.stats.solved).toBe(18);
});

it("preserves provider age and tolerates missing optional fields without making up a calendar", async () => {
  let now = start;
  const read = api(
    () =>
      Response.json(
        { ...input, submissionCalendar: { "123456789": 2 } },
        { headers: { Age: "1800" } },
      ),
    () =>
      new Response(null, { status: 429, headers: { "Retry-After": "2000" } }),
  );
  const app = createApp(fixture, () => now, {
    hosted: true,
    leetcode: leetcodeLive(read),
  });
  const res = await request(app)
    .get(levels)
    .expect(200)
    .expect("X-GitGlyph-State", "snapshot");
  expect(res.body.toString()).toContain("AS OF · 2026-12-19 23:25 UTC");
  await request(app).get(practice).expect(503);
  now = new Date(+now + liveRefreshMs);
  await request(app).get(levels).expect(200);
  expect(read).toHaveBeenCalledTimes(4);
});

it("respects upstream cooldowns and dates stale cards, then recovers without waiting another 15 minutes", async () => {
  let now = start;
  let limited = false;
  const read = api(() =>
    limited
      ? new Response(null, { status: 429, headers: { "Retry-After": "120" } })
      : Response.json(input),
  );
  const get = createLeetcodeService(leetcodeLive(read), () => now);
  expect((await get()).state).toBe("live");
  now = new Date(+now + liveRefreshMs);
  limited = true;
  expect(await get()).toMatchObject({
    state: "stale",
    stats: { observedAt: start.toISOString() },
  });
  now = new Date(+now + 119999);
  expect((await get()).state).toBe("stale");
  expect(read).toHaveBeenCalledTimes(4);
  limited = false;
  now = new Date(+now + 1);
  expect((await get()).state).toBe("live");
  now = new Date(+now + dayMs);
  limited = true;
  await expect(get()).rejects.toMatchObject({ retryAfterMs: 120000 });
});

it("refuses malformed, misattributed and inconsistent profile responses before optional requests", async () => {
  for (const value of [
    { ...input, status: "error" },
    { ...input, platform: "github" },
    { ...input, username: "other" },
    { ...input, data: { ...input.data, totalSolved: 19 } },
    {
      ...input,
      data: { totalSolved: 0, byDifficulty: { easy: 1, medium: 0, hard: -1 } },
    },
    { data: {} },
  ]) {
    const read = api(() => Response.json(value));
    const app = createApp(fixture, () => start, {
      leetcode: leetcodeLive(read),
    });
    const res = await request(app)
      .get(levels)
      .expect(503)
      .expect("Cache-Control", "no-store");
    expect(res.body.toString()).not.toMatch(/DEMO|301<|LIVE/);
    expect(read).toHaveBeenCalledOnce();
  }
});
