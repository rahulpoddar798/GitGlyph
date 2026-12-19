import { DOMParser } from "@xmldom/xmldom";
import { expect, it, vi } from "vitest";
import request from "supertest";
import { createApp } from "../src/app.js";
import { fixture } from "../src/providers/fixture.js";
import { github, historyRanges } from "../src/providers/github.js";
import { parseInventory } from "../src/providers/inventory.js";
import { portfolio, streaks, type Repository } from "../src/dashboard.js";
import { dayMs, username, yearDates, ProviderError } from "../src/activity.js";
import { createService, ttlMs } from "../src/service.js";
import { cards } from "../src/renderers/dashboard.js";

const start = new Date("2026-12-19T12:00:00Z");
const url = (key: string) => "/api/" + key + "?username=" + username;
const svg = (res: request.Response) => res.body.toString("utf8") as string;

it("aligns disjoint periods including leap dates without duplicating the rolling year", () => {
  const dates = historyRanges("2024-02-28", "2025-03-02").flat();
  expect(dates.slice(0, 3)).toEqual(["2024-02-28", "2024-02-29", "2024-03-01"]);
  expect(dates.at(-1)).toBe("2025-03-01");
  expect(
    dates.every(
      (d, i) => Date.parse(d) === Date.parse("2024-02-28") + i * dayMs,
    ),
  ).toBe(true);
  expect(historyRanges("2025-01-01", "2024-03-01")).toEqual([]);
});

it("counts adjacent UTC days across New Year and breaks a streak on a gap or zero", () => {
  const rows = ["2024-12-31", "2025-01-01", "2025-01-02", "2025-01-04"].map(
    (date) => ({ date, contributionCount: 2 }),
  );
  expect(streaks(rows, "2024-12-31")).toMatchObject({
    total: 8,
    longest: 3,
    start: "2024-12-31",
    end: "2025-01-02",
    current: 1,
  });
  rows.push({ date: "2025-01-05", contributionCount: 0 });
  expect(streaks(rows, "2024-12-31").current).toBe(0);
  expect(streaks([], "2024-12-31")).toMatchObject({
    total: 0,
    current: 0,
    longest: 0,
  });
});

it("aggregates bytes before ranking and excludes forks from language and star totals", () => {
  const original: Repository = {
    name: "a",
    isFork: false,
    stars: 2,
    forks: 3,
    languages: [
      { name: "A", size: 60 },
      { name: "B", size: 20 },
    ],
  };
  const results = portfolio([
    original,
    { ...original, name: "b", languages: [{ name: "B", size: 20 }] },
    {
      ...original,
      name: "fork",
      isFork: true,
      latest: { date: "2026-01-01", message: "from fork" },
    },
  ]);
  expect(results).toMatchObject({
    originals: 2,
    forks: 1,
    stars: 4,
    receivedForks: 6,
    languages: [
      { name: "A", percent: 60 },
      { name: "B", percent: 40 },
    ],
    recent: [{ name: "fork" }],
  });
  expect(portfolio([]).languages).toEqual([]);
  const many = portfolio([
    {
      ...original,
      languages: Array.from("ABCDEFGH", (name) => ({ name, size: 1 })),
    },
  ]);
  expect(many.languages[5]).toEqual({ name: "Other", percent: 37.5 });
});

it("serves all demo endpoints as safe XML with one shared snapshot and one detail lookup", async () => {
  const provider = {
    ...fixture,
    load: vi.fn(fixture.load),
    loadDetails: vi.fn(fixture.loadDetails),
  };
  const app = createApp(provider);
  const rendered = await Promise.all(
    Object.keys(cards).map(async (key) => {
      const res = await request(app)
        .get(url(key))
        .expect(200)
        .expect("Content-Type", /image\/svg\+xml/);
      const xml = svg(res);
      const doc = new DOMParser({
        onError: (_, message) => {
          throw Error(message);
        },
      }).parseFromString(xml, "image/svg+xml");
      expect(doc.documentElement?.localName).toBe("svg");
      expect(xml).toContain("DEMO · 19 DEC 2026");
      expect(xml).not.toMatch(
        /<script|href\s*=|url\(|<!DOCTYPE|<!ENTITY|\son\w+=/i,
      );
      return xml;
    }),
  );
  expect(provider.load).toHaveBeenCalledTimes(1);
  expect(provider.loadDetails).toHaveBeenCalledTimes(1);
  const dashboard = rendered.at(-1)!;
  for (const value of [
    "151",
    "16 May",
    "18 May",
    "50.84%",
    "Campaign Agent",
    "PUBLIC REPOSITORIES",
  ])
    expect(dashboard).toContain(value);
});

it("keeps base endpoints available on detail failure and dates the previous full dashboard", async () => {
  let now = start;
  const provider = {
    ...fixture,
    mode: "live" as const,
    loadDetails: vi.fn(fixture.loadDetails),
  };
  const app = createApp(provider, () => now);
  await request(app).get(url("monthly")).expect(200);
  expect(provider.loadDetails).not.toHaveBeenCalled();
  await request(app).get(url("repos")).expect(200);
  now = new Date(+start + ttlMs);
  provider.loadDetails.mockRejectedValue(new ProviderError(true));
  const stale = await request(app)
    .get(url("dashboard"))
    .expect(200)
    .expect("Cache-Control", "no-store");
  expect(svg(stale)).toContain("STALE · 2026-12-19 12:00 UTC");
  expect(svg(await request(app).get(url("stats")).expect(200))).toContain(
    "LIVE · 2026-12-19 12:15 UTC",
  );
  await request(createApp(provider)).get(url("dashboard")).expect(503);
});

const inventoryNode = {
  name: "A&B",
  isFork: false,
  stargazerCount: 0,
  forkCount: 1,
  languages: { totalSize: 5, edges: [{ size: 5, node: { name: "A<&" } }] },
  defaultBranchRef: {
    target: {
      history: {
        nodes: [
          {
            committedDate: "2026-12-12T00:00:00Z",
            messageHeadline: '<script> "hello" & hi',
          },
        ],
      },
    },
  },
};
it("rejects partial inventories, duplicate repos and truncated languages", () => {
  expect(() => parseInventory({ totalCount: 1, nodes: [] }, 1)).toThrow(
    ProviderError,
  );
  expect(() =>
    parseInventory({ totalCount: 2, nodes: [inventoryNode, inventoryNode] }, 2),
  ).toThrow(ProviderError);
  expect(() =>
    parseInventory(
      {
        totalCount: 1,
        nodes: [{ ...inventoryNode, languages: { totalSize: 1, edges: [] } }],
      },
      1,
    ),
  ).toThrow(ProviderError);
});

function collection(dates: string[]) {
  const weeks = [];
  for (let i = 0; i < dates.length; i += 7) {
    weeks.push({
      contributionDays: dates
        .slice(i, i + 7)
        .map((date) => ({ date, contributionCount: 1 })),
    });
  }
  return {
    restrictedContributionsCount: 0,
    totalCommitContributions: 1,
    contributionCalendar: { totalContributions: dates.length, weeks },
  };
}

it("calculates all-time summaries from live-shaped responses, escapes text and preserves the annual total", async () => {
  const response = (data: unknown) =>
    Response.json({ data }, { headers: { "x-oauth-scopes": "" } });
  const fetcher = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(
      response({
        user: {
          id: "account",
          createdAt: "2025-12-18T00:00:00Z",
          repositories: { totalCount: 1 },
          contributionsCollection: collection(yearDates(start)),
        },
        search: { issueCount: 1 },
      }),
    )
    .mockResolvedValueOnce(
      response({
        user: {
          period0: collection(["2025-12-18", "2025-12-19"]),
          repositories: { totalCount: 1, nodes: [inventoryNode] },
        },
      }),
    );
  const card = await createService(github("test", fetcher), () => start)(true);
  const details = JSON.parse(String(fetcher.mock.calls[1]![1]!.body));
  expect(details.query).toContain("privacy:PUBLIC");
  expect(details.query).toContain("2025-12-19T23:59:59Z");
  expect(details.variables).toMatchObject({
    author: "account",
    login: username,
    until: start.toISOString(),
  });
  expect(card.stats.contributions).toBe(365);
  expect(card.details?.streak).toMatchObject({
    total: 367,
    longest: 367,
    current: 367,
  });
  const xml = cards.dashboard(card);
  expect(xml).toContain("A&amp;B");
  expect(xml).toContain("&lt;script&gt; &quot;hello&quot; &amp; hi");
  expect(xml).not.toContain("<script>");
});
