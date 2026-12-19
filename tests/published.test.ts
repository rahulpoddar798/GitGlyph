import { it, expect, vi } from "vitest";
import request from "supertest";
import { createApp } from "../src/app.js";
import { createService } from "../src/service.js";
import { fixture } from "../src/providers/fixture.js";
import { published, serializePublicCard } from "../src/providers/published.js";
import { dayMs, username } from "../src/activity.js";

const time = new Date("2026-12-19T10:00:00Z");
const endpoint = "/api/dashboard?username=" + username;
async function input() {
  const card = await createService(fixture, () => time)(true);
  expect(() => serializePublicCard(card)).toThrow();
  const portfolio = card.details!.portfolio;
  for (const commit of portfolio.recent) commit.date += "T00:00:00Z";
  card.stats.account = { id: "hidden-id", created: "2024-09-04" };
  const json = serializePublicCard({ ...card, state: "live" });
  expect(json).not.toContain("hidden-id");
  return JSON.parse(json);
}

it("renders a public snapshot on demand with its original date and no metrics", async () => {
  const data = await input();
  const load = vi.fn<typeof fetch>(async () => Response.json(data));
  let now = new Date(+time + 60_000);
  const app = createApp(published(load), () => now, { hosted: true });
  await request(app).get("/api/metrics").expect(404);
  await request(app).get("/api/stats?username=foo").expect(404);
  expect(load).not.toHaveBeenCalled();
  const svg = await request(app)
    .get(endpoint)
    .expect(200)
    .expect("Vercel-CDN-Cache-Control", "public, s-maxage=300");
  expect(svg.body.toString()).toContain("AS OF · 2026-12-19 10:00 UTC");
  await request(app)
    .get("/api/stats?username=" + username)
    .expect(200);
  expect(load).toHaveBeenCalledOnce();
  now = new Date(+time + 90 * 60000);
  const older = await request(app)
    .get(endpoint)
    .expect(200)
    .expect("Cache-Control", "no-store");
  expect(older.body.toString()).toContain("STALE · 2026-12-19 10:00 UTC");
  now = new Date(+time + dayMs);
  await request(app).get(endpoint).expect(503);
});
it("fails closed on missing, inconsistent or unexpected source data", async () => {
  const data = await input();
  for (const altered of [
    { ...data, contributions: 0 },
    { ...data, version: 2 },
    { ...data, login: "anyone" },
    { ...data, days: [] },
    { ...data, publishedAt: "2099-01-01T00:00:00Z" },
    {},
  ]) {
    const app = createApp(
      published(async () => Response.json(altered)),
      () => time,
      { hosted: true },
    );
    await request(app)
      .get(endpoint)
      .expect(503)
      .expect("Cache-Control", "no-store");
  }
});
