import { dayMs, type Day } from "../activity.js";
import type { Card } from "../service.js";
import { githubIcon } from "./icon.js";

// Geometry, fonts and colors extracted from reference/generator/design.cjs.
export const white = "#f7f6ff",
  dim = "#b3bad6",
  cyan = "#6de3e5",
  stroke = "#303352";
export const mono = "Consolas, Liberation Mono, monospace";
const palette = [
  "#252940",
  "#604c9d",
  "#9672e6",
  "#c9a1ff",
  "#5ee0da",
] as const;
export const months = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(
  " ",
);

export function escapeXml(value: string | number) {
  return String(value)
    .replace(
      /[^\u0009\u000A\u000D\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu,
      "�",
    )
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}
export function txt(
  x: number,
  y: number,
  label: string | number,
  size: number,
  color = white,
  weight = 400,
  anchor = "start",
  font = "Arial, sans-serif",
  spacing = 0,
) {
  return `<text x="${x}" y="${y}" font-family="${font}" font-size="${size}" fill="${color}" font-weight="${weight}" text-anchor="${anchor}" letter-spacing="${spacing}">${escapeXml(label)}</text>`;
}
export function rect(
  x: number,
  y: number,
  w: number,
  h: number,
  fill: string,
  r: number,
) {
  return `<rect x="${x.toFixed(2)}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${fill}"/>`;
}
function panel(body: string) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="300" viewBox="0 0 900 300" role="img"><rect x=".5" y=".5" width="899" height="299" rx="14" fill="#121427" stroke="${stroke}"/>${githubIcon}${txt(60, 43, "Contribution calendar", 22, white, 700)}${body}</svg>`;
}

function calendar(days: Day[]) {
  const first = days[0];
  if (!first) return "";
  const start = new Date(first.date);
  const offset = start.getUTCDay();
  const columns = Math.ceil((offset + days.length) / 7);
  const spacing = Math.min(15.4, 800.8 / Math.max(1, columns - 1));
  let body = "";
  for (let i = 0; i < columns * 7; i++) {
    const date = new Date(start.getTime() + (i - offset) * dayMs);
    const x = 61 + Math.floor(i / 7) * spacing,
      y = 168 + (i % 7) * 14;
    // The first partial month needs two full columns for its label.
    if (
      date.getUTCDate() === 1 ||
      (i === 0 &&
        new Date(+date + 13 * dayMs).getUTCMonth() === date.getUTCMonth())
    )
      body += txt(
        x,
        158,
        months[date.getUTCMonth()]!,
        12,
        dim,
        400,
        "start",
        mono,
      );
    const day = days[i - offset];
    if (!day) {
      body += rect(x, y, 12.7, 11.7, palette[0], 2.3);
      continue;
    }
    const n = day.contributionCount;
    const fill = palette[n === 0 ? 0 : n < 3 ? 1 : n < 8 ? 2 : n < 15 ? 3 : 4];
    body += `<g><title>${escapeXml(day.date)} · ${n} contributions</title>${rect(x, y, 12.7, 11.7, fill, 2.3)}</g>`;
  }
  return (
    body +
    ["Mon", "Wed", "Fri"]
      .map((label, i) =>
        txt(24, 192 + 28 * i, label, 12, dim, 400, "start", mono),
      )
      .join("")
  );
}

export function stamp(card: Card) {
  if (card.state === "demo") {
    const end = card.stats.days.at(-1)?.date;
    if (!end) return "DEMO";
    return (
      "DEMO · " +
      new Date(end)
        .toLocaleDateString("en-GB", {
          timeZone: "UTC",
          day: "numeric",
          month: "short",
          year: "numeric",
        })
        .toUpperCase()
    );
  }
  const time = card.stats.publishedAt ?? card.fetchedAt.toISOString();
  return (
    (card.state === "live" && card.stats.publishedAt
      ? "AS OF"
      : card.state.toUpperCase()) +
    " · " +
    time.slice(0, 10) +
    " " +
    time.slice(11, 16) +
    " UTC"
  );
}

export function renderCard(card: Card) {
  const { stats } = card;
  let body = txt(875, 42, stamp(card), 13, dim, 400, "end", mono);
  if (stats.publicLogin)
    body += txt(
      316,
      42,
      "@" + stats.publicLogin,
      12.5,
      dim,
      400,
      "start",
      mono,
    );
  const metrics =
    stats.publicLogin !== undefined
      ? ([
          [stats.contributions, "Contributions", "Last 12 months"],
          [stats.activeDays, "Active days", "Last 12 months"],
          [stats.peak?.contributionCount ?? 0, "Best day", "Contributions"],
          [stats.windowStreak.current, "Current streak", "Days"],
          [stats.windowStreak.longest, "Longest streak", "Days in 12 months"],
        ] as const)
      : ([
          [stats.contributions, "Contributions", "Last 12 months"],
          [stats.commits, "Commits", "Last 12 months"],
          [stats.activeDays, "Active days", "Last 12 months"],
          [stats.pullRequests, "Pull requests", "Total"],
          [stats.repositories, "Repositories", "Public"],
        ] as const);
  metrics.forEach(([value, title, range], i) => {
    const x = 26 + i * 177;
    if (i)
      body += `<path d="M${x - 18} 68L${x - 18} 128" stroke="${stroke}" stroke-width="1"/>`;
    body +=
      txt(x, 93, value, 32, i ? white : cyan, 700) +
      txt(x, 113, title, 15, white, 600) +
      txt(x, 132, range, 12.5, dim);
  });
  body += calendar(stats.days);
  const peak = stats.peak;
  let label = "No contributions in the last 12 months";
  if (peak) {
    const date = new Date(peak.date).toLocaleDateString("en-GB", {
      timeZone: "UTC",
      day: "numeric",
      month: "long",
    });
    label = `Peak day   ·   ${peak.contributionCount} contribution${peak.contributionCount === 1 ? "" : "s"} on ${date}`;
  }
  body +=
    txt(24, 286, label, 13.5, dim) +
    txt(737, 286, "Less", 12, dim, 400, "end") +
    txt(873, 286, "More", 12, dim, 400, "end");
  palette.forEach((color, i) => {
    body += rect(748 + 17 * i, 275, 13, 12, color, 2);
  });
  return panel(body);
}
export function unavailable() {
  return panel(
    txt(450, 158, "GitHub activity unavailable", 22, dim, 600, "middle"),
  );
}
