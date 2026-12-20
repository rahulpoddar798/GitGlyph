import request from "supertest";
import { expect, it, vi } from "vitest";
import { createApp } from "../src/app.js";
import { yearDates } from "../src/activity.js";
import { fixture } from "../src/providers/fixture.js";
import { publicGithub } from "../src/providers/public-github.js";
import { perAccount, ttlMs } from "../src/service.js";
import { builder } from "../src/builder.js";

const start = new Date("2026-12-20T01:00:00Z");
const calendar = (total: number) =>
  yearDates(start)
    .map(
      (
        date,
        i,
      ) => `<td data-date="${date}" id="contribution-day-component-${i}"></td>
<tool-tip for="contribution-day-component-${i}">${i ? "No" : total} contributions on ${date}</tool-tip>`,
    )
    .join("");
const repo = {
  owner: { login: "Alice" },
  name: "App & <demo>",
  language: "Rust",
  private: false,
  fork: false,
  stargazers_count: 12,
  forks_count: 4,
  pushed_at: start.toISOString(),
};
const setup = (read: typeof fetch, now = () => start) =>
  request(
    createApp(fixture, now, {
      hosted: true,
      publicGithub: publicGithub(read),
      backup: fixture,
    }),
  );
const path = (name: string, login: string) =>
  "/api/" + name + "?username=" + login;

it("shares a calendar only across the same normalized handle and defers REST until needed", async () => {
  const read = vi.fn<typeof fetch>(async (url) => {
    if (String(url).startsWith("https://api.github.com/"))
      return Response.json([
        repo,
        { ...repo, name: "Fork", fork: true, language: "JavaScript" },
      ]);
    return new Response(calendar(String(url).includes("/alice/") ? 17 : 42));
  });
  const api = setup(read);
  const [first, second, streak] = await Promise.all([
    api.get(path("stats", "ALICE")),
    api.get(path("stats", "bob")),
    api.get(path("streak", "alice")),
  ]);
  expect(read).toHaveBeenCalledTimes(2);
  expect(first.headers["x-gitglyph-source"]).toBe("github-public");
  expect(first.body.toString()).toMatch(/@alice<.*>17<\/text>/);
  expect(second.body.toString()).toMatch(/@bob<.*>42<\/text>/);
  expect(streak.body.toString()).toContain(">12 months</text>");
  expect(first.body.toString().match(/>Dec<\/text>/g)).toHaveLength(1);
  const result = await api.get(path("dashboard", "Alice")).expect(200);
  const svg = result.body.toString();
  expect(svg).toContain("App &amp; &lt;demo&gt;");
  expect(svg).toContain("100.00%");
  expect(svg).not.toMatch(/DEMO|All time|Commits|Pull requests|<demo>/);
  await api.get(path("languages", "alice")).expect(200);
  expect(read).toHaveBeenCalledTimes(3);
  for (const [url, init] of read.mock.calls) {
    expect(String(url)).toMatch(
      /^https:\/\/(api\.)?github\.com\/users\/(alice|bob)\//,
    );
    expect(init).toMatchObject({ credentials: "omit", redirect: "error" });
    expect(new Headers(init?.headers).has("authorization")).toBe(false);
  }
});

it("rejects invalid queries before fetching and never serves the maintainer backup for a missing profile", async () => {
  const read = vi.fn<typeof fetch>(
    async () => new Response(null, { status: 404 }),
  );
  const api = setup(read);
  for (const name of [
    "a%2Fb",
    "a--b",
    "a&username=b",
    "a&url=other",
    "a".repeat(40),
  ])
    await api.get(path("stats", name)).expect(400);
  expect(read).not.toHaveBeenCalled();
  const missing = await api
    .get(path("dashboard", "absent"))
    .expect(404)
    .expect("Cache-Control", "no-store");
  expect(missing.body.toString()).not.toContain("DEMO");
});

it("keeps stale data isolated after invalid or incomplete calendar results", async () => {
  let now = start;
  const api = setup(
    async () => new Response(now === start ? calendar(73) : ""),
    () => now,
  );
  await api.get(path("stats", "alice")).expect(200);
  now = new Date(+start + ttlMs);
  const stale = await api
    .get(path("stats", "alice"))
    .expect("X-GitGlyph-State", "stale");
  expect(stale.body.toString()).toMatch(/STALE .*@alice.*>73</);
  await api.get(path("stats", "bob")).expect(503);
});

it.each([
  { ...repo, private: true },
  { ...repo, owner: { login: "someone" } },
])("rejects private or unrelated inventory", async (bad) => {
  const api = setup(async (url) =>
    String(url).includes("/repos?")
      ? Response.json([bad])
      : new Response(calendar(2)),
  );
  await api.get(path("repos", "alice")).expect(503);
  await api.get(path("stats", "alice")).expect(200);
});

it("shares REST quota cooldowns across usernames while calendars remain available", async () => {
  const read = vi.fn<typeof fetch>(async (url) =>
    String(url).includes("/repos?")
      ? new Response(null, { status: 429, headers: { "Retry-After": "2400" } })
      : new Response(calendar(4)),
  );
  const api = setup(read);
  for (const login of ["alice", "bob"]) {
    await api
      .get(path("dashboard", login))
      .expect(503)
      .expect("Retry-After", "2400");
    await api.get(path("streak", login)).expect(200);
  }
  expect(read).toHaveBeenCalledTimes(3);
});

it("bounds service storage and evicts the least recently used account", () => {
  const get = perAccount((login) => ({ login }), 2);
  const one = get("one"),
    two = get("two");
  expect(get("one")).toBe(one);
  get("three");
  expect(get("two")).not.toBe(two);
});

it("builds copyable Markdown with the selected handles and never reflects arbitrary HTML or host headers", async () => {
  const read = vi.fn<typeof fetch>();
  const api = setup(read);
  await api.get("/builder").expect(200, /Example/);
  const page = await api
    .get("/builder?github=Alice&leetcode=LC_1&card=monthly&practice=leetcode")
    .set("Host", "other.example")
    .expect(200);
  expect(page.text).toContain(
    "[![Monthly contributions for @alice](https://gitglyph.vercel.app/api/monthly?username=alice)](https://github.com/alice)",
  );
  expect(page.text).toContain("/api/leetcode?username=LC_1");
  expect(page.text).not.toMatch(
    /other.example|\/api\/practice|torvalds|rahulpoddar798\)/,
  );
  expect(page.headers["content-security-policy"]).toContain(
    "script-src 'nonce-",
  );
  const lc = await api.get("/builder?leetcode=LC_1").expect(200);
  expect(lc.text).toContain("/api/practice?username=LC_1");
  expect(lc.text).not.toContain("/api/stats");
  await api.get("/builder?github=%3Cscript%3E").expect(400);
  await api.get("/builder?card=invalid").expect(400);
  expect(() => builder("http://localhost")).toThrow();
  expect(read).not.toHaveBeenCalled();
});
