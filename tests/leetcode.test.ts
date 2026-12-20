import { DOMParser } from "@xmldom/xmldom";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it, vi } from "vitest";
import request from "supertest";
import { editor } from "../scripts/leetcode.js";
import { dayMs, ProviderError } from "../src/activity.js";
import { createApp } from "../src/app.js";
import { calculateLeetcode, leetcodeUsername } from "../src/leetcode.js";
import { createLeetcodeService } from "../src/leetcode-service.js";
import { fixture } from "../src/providers/fixture.js";
import { leetcodeFeed } from "../src/providers/leetcode.js";

const time = new Date("2026-12-19T10:00:00Z");
const levels = "/api/leetcode?username=" + leetcodeUsername;
const practice = "/api/practice?username=" + leetcodeUsername;
const numbers = {
  easy: 10,
  medium: 20,
  hard: 3,
  practice: { submissions: 20, activeDays: 6, longestStreak: 3 },
  contest: { rating: 1599.8, attended: 1 },
  badges: [50],
};
const sample = {
  ...numbers,
  username: leetcodeUsername,
  observedAt: time.toISOString(),
};
const svg = (res: request.Response): string => res.body.toString("utf8");

it("renders both dated reference cards as self-contained demo SVGs", async () => {
  const app = createApp(fixture, () => new Date("2029-05-21"));
  for (const path of [levels, practice]) {
    const res = await request(app)
      .get(path)
      .expect(200)
      .expect("Content-Type", /image\/svg\+xml/)
      .expect("X-GitGlyph-Source", "leetcode-demo");
    const xml = svg(res);
    const doc = new DOMParser({
      onError: (_, message) => {
        throw Error(message);
      },
    }).parseFromString(xml, "image/svg+xml");
    expect(doc.documentElement?.getAttribute("viewBox")).toBe("0 0 440 221");
    expect(xml).toContain("DEMO · 19 DEC 2026");
    expect(xml).not.toMatch(
      /<script|href\s*=|url\(|<!DOCTYPE|<!ENTITY|\son\w+=|NaN|Infinity/i,
    );
    const expected =
      path === levels
        ? ["301", "90", "185", "26", "@rahul_kumar000"]
        : ["711", "152", "16 days", "1,460", "PRACTICE &amp; CONTESTS"];
    for (const label of expected)
      expect(xml).toContain(">" + label + "</text>");
  }
});

it("rejects unsupported accounts, repeated and extra parameters before fetching", async () => {
  const load = vi.fn<typeof fetch>();
  const app = createApp(fixture, undefined, { leetcode: leetcodeFeed(load) });
  for (const query of [
    "",
    "?username=",
    "?username=%3Csvg%3E",
    "?username=a&username=b",
    "?username=rahul_kumar000&url=bad",
  ]) {
    await request(app)
      .get("/api/leetcode" + query)
      .expect(400);
  }
  await request(app).get("/api/practice?username=someone_else").expect(404);
  await request(app)
    .get("/api/stats?username=" + leetcodeUsername)
    .expect(400);
  expect(load).not.toHaveBeenCalled();
});

it("calculates totals, leap dates and consecutive activity from a complete rolling year", () => {
  const daily = Array<number>(366).fill(0);
  daily.splice(0, 4, 5, 2, 0, 4);
  const leap = {
    ...sample,
    observedAt: "2024-02-29T23:01:00Z",
    practice: daily,
  };
  expect(calculateLeetcode(leap)).toMatchObject({
    solved: 33,
    practice: { submissions: 11, activeDays: 3, longestStreak: 2 },
  });
  expect(() =>
    calculateLeetcode({ ...leap, practice: daily.slice(1) }),
  ).toThrow(ProviderError);
  expect(() => calculateLeetcode({ ...sample, practice: daily })).toThrow(
    ProviderError,
  );
});

it("handles zero solves, no contests and absent practice without inventing data", async () => {
  const input = {
    username: leetcodeUsername,
    observedAt: sample.observedAt,
    easy: 0,
    medium: 0,
    hard: 0,
  };
  const app = createApp(fixture, () => time, {
    leetcode: leetcodeFeed(async () => Response.json(input)),
  });
  const body = svg(await request(app).get(levels).expect(200));
  expect(body).toContain(">0</text>");
  expect(body).not.toMatch(/NaN|Infinity|DEMO|301<\/text>/);
  await request(app).get(practice).expect(503);
});

it("shares one public read, observes expiry and uses an updated difficulty mix", async () => {
  let clock = time;
  const load = vi.fn<typeof fetch>(
    async () => new Response(JSON.stringify(sample)),
  );
  const provider = leetcodeFeed(load);
  const get = createLeetcodeService(provider, () => clock);
  const cards = await Promise.all(Array.from({ length: 12 }, () => get()));
  expect(cards.every((c) => c === cards[0])).toBe(true);
  expect(load).toHaveBeenCalledOnce();
  const [url, init] = load.mock.calls[0]!;
  expect(url).toBe(
    "https://raw.githubusercontent.com/rahulpoddar798/GitGlyph/main/data/leetcode.json",
  );
  expect(init).toMatchObject({
    credentials: "omit",
    redirect: "error",
    signal: expect.any(AbortSignal),
  });
  expect(init?.headers).toBeUndefined();
  load.mockClear();
  const app = createApp(fixture, () => clock, {
    leetcode: provider,
    hosted: true,
  });
  const first = svg(
    await request(app)
      .get(levels)
      .expect(200)
      .expect("X-GitGlyph-Source", "leetcode-github"),
  );
  expect(first).toContain(">33</text>");
  expect(first).toContain("AS OF · 2026-12-19 10:00 UTC");
  clock = new Date(+time + 299999);
  const detail = svg(await request(app).get(practice).expect(200));
  expect(detail).toContain("1,600");
  expect(load).toHaveBeenCalledOnce();
  clock = new Date(+time + 300000);
  load.mockResolvedValueOnce(
    Response.json({ ...sample, observedAt: clock.toISOString(), medium: 21 }),
  );
  const second = svg(await request(app).get(levels).expect(200));
  expect(second).toContain(">34</text>");
  expect(second.match(/stroke-dasharray="[^"]+"/g)).not.toEqual(
    first.match(/stroke-dasharray="[^"]+"/g),
  );
  expect(load).toHaveBeenCalledTimes(2);
});

it("honors rate limits, reuses dated data, recovers and expires by observation time", async () => {
  let clock = time;
  const load = vi.fn<typeof fetch>(async () => Response.json(sample));
  const app = createApp(fixture, () => clock, { leetcode: leetcodeFeed(load) });
  await request(app).get(levels).expect(200);
  clock = new Date(+time + 300000);
  load.mockResolvedValueOnce(
    new Response(null, { status: 429, headers: { "Retry-After": "10" } }),
  );
  for (const path of [practice, levels]) {
    const body = svg(
      await request(app)
        .get(path)
        .expect(200)
        .expect("Cache-Control", "no-store"),
    );
    expect(body).toContain("STALE · 2026-12-19 10:00 UTC");
  }
  expect(load).toHaveBeenCalledTimes(2);
  clock = new Date(+clock + 10000);
  expect(svg(await request(app).get(levels).expect(200))).toContain("AS OF");
  clock = new Date(+time + dayMs);
  expect(svg(await request(app).get(levels).expect(200))).toContain("STALE");
  clock = new Date(+time + 7 * dayMs);
  await request(app).get(levels).expect(503);
});

it("fails closed on malformed, future, wrong-account, inconsistent and missing data", async () => {
  for (const changed of [
    { username: "someone" },
    { hard: -1 },
    { easy: 1.2 },
    { medium: undefined },
    { practice: { submissions: 1, activeDays: 2, longestStreak: 3 } },
    { practice: { submissions: 366, activeDays: 365, longestStreak: 2 } },
    { badges: [50, 50] },
    { observedAt: "2099-01-01T00:00:00Z" },
    { unexpected: "secret" },
  ]) {
    const app = createApp(fixture, () => time, {
      leetcode: leetcodeFeed(async () =>
        Response.json({ ...sample, ...changed }),
      ),
    });
    const res = await request(app)
      .get(levels)
      .expect(503)
      .expect("Cache-Control", "no-store");
    expect(svg(res)).toContain("unavailable");
    expect(svg(res)).not.toMatch(/DEMO|301<\/text>|LIVE|secret/);
  }
  await request(createApp(fixture, undefined, { hosted: true }))
    .get(levels)
    .expect(503);
  await request(createApp({ ...fixture, mode: "live" }))
    .get(practice)
    .expect(503);
  for (const response of [
    new Response("{"),
    new Response("<html>", { headers: { "content-type": "text/html" } }),
    new Response(null, { status: 404 }),
  ]) {
    await expect(
      leetcodeFeed(async () => response).load(),
    ).rejects.toBeInstanceOf(ProviderError);
  }
  await expect(
    leetcodeFeed(async () => {
      throw new DOMException("example", "TimeoutError");
    }).load(),
  ).rejects.toMatchObject({ reason: "transport" });
});

it("accepts reviewed counts only from the local editor and updates both cards without restart", async () => {
  const dir = await mkdtemp(join(tmpdir(), "gitglyph-"));
  const path = join(dir, "profile.json");
  try {
    const app = editor(path);
    const host = "127.0.0.1:3001";
    const client = request(app);
    const post = () =>
      client
        .post("/save")
        .set("Host", host)
        .set("Origin", "http://" + host);
    await client
      .get("/manual")
      .set("Host", host)
      .expect(200, /data-saved="false"/);
    await client
      .get("/editor.js")
      .set("Host", host)
      .expect(200, /Fill|Filled/);
    await client
      .get("/manual" + levels)
      .set("Host", host)
      .expect(503);
    await client
      .get("/demo" + levels)
      .set("Host", host)
      .expect(200);
    await post().set("Origin", "https://example.org").send(numbers).expect(403);
    await post().set("Host", "example.org").send(numbers).expect(403);
    await post()
      .send({ ...numbers, paste: "private text" })
      .expect(400);
    await post().send(numbers).expect(204);
    await client
      .get("/manual")
      .set("Host", host)
      .expect(200, /data-saved="true"/);
    const read = async (url: string) =>
      svg(
        await client
          .get("/manual" + url)
          .set("Host", host)
          .expect(200)
          .expect("X-GitGlyph-Source", "leetcode-file"),
      );
    expect(await read(levels)).toContain(">33</text>");
    await post()
      .send({
        ...numbers,
        hard: 4,
        practice: { ...numbers.practice, submissions: 21 },
      })
      .expect(204);
    expect(await read(levels)).toContain(">34</text>");
    expect(await read(practice)).toContain(">21</text>");
    await post()
      .send({ ...numbers, easy: -1 })
      .expect(400);
    const data = JSON.parse(await readFile(path, "utf8"));
    expect(data.hard).toBe(4);
    expect(data.solved).toBeUndefined();
    expect(data.username).toBe(leetcodeUsername);
    await request(createApp(fixture)).post("/save").send(numbers).expect(404);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
