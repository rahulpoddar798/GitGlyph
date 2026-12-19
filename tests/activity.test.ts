import { readFileSync } from "node:fs";
import { DOMParser } from "@xmldom/xmldom";
import { expect, it } from "vitest";
import { calculate, yearDates, username } from "../src/activity.js";
import { fixture } from "../src/providers/fixture.js";
import { renderCard, escapeXml } from "../src/renderers/activity.js";
import { createService } from "../src/service.js";

function parse(svg: string) {
  return new DOMParser({
    onError: (_level, msg) => {
      throw Error(msg);
    },
  }).parseFromString(svg, "image/svg+xml");
}
const reference = parse(
  readFileSync("reference/profile/assets/activity.svg", "utf8"),
);
const now = new Date("2026-12-19");

it("reproduces every nonzero source record and derives the totals", async () => {
  const { stats } = await createService(fixture)();
  expect(stats).toMatchObject({
    contributions: 148,
    activeDays: 22,
    commits: 122,
    pullRequests: 4,
    repositories: 14,
    peak: { date: "2026-09-23", contributionCount: 40 },
  });
  expect(stats.monthly["2026-05"]).toBe(50);
  const titles = Array.from(reference.getElementsByTagName("title")).map(
    (t) => t.textContent,
  );
  expect(
    stats.days.map(
      (d) => d.date + " · " + d.contributionCount + " contributions",
    ),
  ).toEqual(titles.slice(-365));
});

it("matches the reference geometry, label scopes and colors and emits self-contained XML", async () => {
  const svg = renderCard(await createService(fixture)());
  const doc = parse(svg);
  expect(doc.documentElement?.namespaceURI).toBe("http://www.w3.org/2000/svg");
  const cells = (d: typeof doc) =>
    Array.from(d.getElementsByTagName("rect"))
      .filter((r) => r.getAttribute("width") === "12.7")
      .map((r) => [
        Number(r.getAttribute("x")),
        r.getAttribute("y"),
        r.getAttribute("fill"),
      ]);
  expect(cells(doc)).toHaveLength(371);
  expect(cells(doc)).toEqual(cells(reference));
  const texts = (d: typeof doc) =>
    Array.from(d.getElementsByTagName("text")).map((t) => t.textContent);
  expect(texts(doc)).toEqual(
    texts(reference).map((text) =>
      text === "19 DEC 2026" ? "DEMO · 19 DEC 2026" : text,
    ),
  );
  expect(svg).not.toMatch(
    /<script|href\s*=|url\(|<!DOCTYPE|<!ENTITY|\son\w+=/i,
  );
  const raw = "A & <script> \"B\" 'C'";
  const escaped = escapeXml(raw);
  expect(escaped).not.toMatch(/[<>"']/);
  expect(
    parse("<text>" + escaped + "</text>").documentElement?.textContent,
  ).toBe(raw);
});

it("recalculates the peak and calendar after changes, including an empty year", async () => {
  const data = await fixture.load(username, now);
  for (const day of data.days) day.contributionCount = 0;
  const render = () =>
    renderCard({ stats: calculate(data), state: "live", fetchedAt: now });
  expect(render()).toContain("No contributions");
  expect(calculate(data)).toMatchObject({
    activeDays: 0,
    contributions: 0,
    peak: undefined,
  });
  data.days[0]!.contributionCount = 41;
  data.days[1]!.contributionCount = 41;
  expect(render()).toContain("41 contributions on 20 December");
  expect(render()).toContain(">82</text>");
  expect(calculate(data).monthly["2025-12"]).toBe(82);
});

it("aligns partial weeks across year boundaries and leap years", () => {
  const dates = yearDates(new Date("2024-02-29T13:45:00Z"));
  expect(dates).toHaveLength(366);
  expect(dates[0]).toBe("2023-03-01");
  expect(dates.at(-1)).toBe("2024-02-29");
  expect(yearDates(new Date("2025-02-28"))[0]).toBe("2024-02-29");
  expect(yearDates(new Date("2025-03-01"))[0]).toBe("2024-03-02");
  const days = dates.map((date) => ({ date, contributionCount: 0 }));
  const svg = renderCard({
    stats: calculate({ days, commits: 0, repositories: 0, pullRequests: 0 }),
    state: "live",
    fetchedAt: now,
  });
  expect(svg).toMatch(/2023-03-01[^<]+<\/title><rect x="61.00" y="210"/);
  expect(svg).toMatch(/2024-02-29[^<]+<\/title><rect x="861.80" y="224"/);
  expect(svg).toContain("2023-12-31");
  expect(svg).toContain("2024-01-01");
});
