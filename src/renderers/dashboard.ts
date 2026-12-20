import type { Card } from "../service.js";
import {
  cyan,
  dim,
  white,
  stroke,
  mono,
  months,
  txt,
  rect,
  stamp,
  renderCard,
} from "./activity.js";
const purple = "#bb9bff",
  gold = "#ffc482",
  rose = "#ff92bb";
const colors = ["#849dff", "#ffcf68", purple, cyan, "#79ca8a", "#ff9377"];

function shell(
  height: number,
  title: string,
  accent: string,
  card: Card,
  body: string,
) {
  const status = stamp(card).replace(/ \d\d:\d\d UTC$/, "");
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="440" height="${height}" viewBox="0 0 440 ${height}" role="img"><rect x=".5" y=".5" width="439" height="${height - 1}" rx="14" fill="#121427" stroke="${stroke}"/>` +
    txt(22, 31, title, 11.5, accent, 700, "start", mono, 1.4) +
    txt(
      418,
      31,
      status,
      10.5,
      card.state === "stale" ? gold : dim,
      400,
      "end",
      mono,
    ) +
    body +
    "</svg>"
  );
}

function clip(value: string, limit: number) {
  const chars = Array.from(value);
  return chars.length > limit
    ? chars.slice(0, limit - 1).join("") + "…"
    : value;
}

function trio(rows: [number, string, string][], footer: string) {
  let body = "";
  rows.forEach(([value, label, caption], i) => {
    const x = 74 + i * 146;
    if (i) body += `<path d="M${x - 73} 65v80" stroke="${stroke}"/>`;
    body +=
      txt(x, 102, value, 35, [white, cyan, gold][i], 700, "middle") +
      txt(x, 128, label, 15, white, 700, "middle") +
      txt(x, 149, caption, 12, dim, 400, "middle");
  });
  return body + txt(220, 182, footer, 13, purple, 400, "middle");
}

function shortDate(date: string) {
  const d = new Date(date);
  return d.getUTCDate() + " " + months[d.getUTCMonth()];
}

export function renderStreak(card: Card) {
  const window =
    card.stats.publicLogin !== undefined ? card.stats.windowStreak : undefined;
  const s = window ?? card.details!.streak;
  const first = new Date(s.since);
  const period =
    s.start && s.end
      ? shortDate(s.start) +
        (s.start.slice(0, 4) !== s.end.slice(0, 4)
          ? " " + s.start.slice(0, 4)
          : "") +
        (s.longest > 1 ? " – " + shortDate(s.end) : "")
      : "No active days";
  return shell(
    199,
    "CONTRIBUTION STREAK",
    cyan,
    card,
    trio(
      [
        [
          s.total,
          window ? "12 months" : "All time",
          "Since " + months[first.getUTCMonth()] + " " + first.getUTCFullYear(),
        ],
        [s.current, "Current", "days"],
        [s.longest, "Longest", "days"],
      ],
      s.start
        ? "Longest streak   ·   " + period + " " + s.end!.slice(0, 4)
        : period,
    ),
  );
}

export function renderRepos(card: Card) {
  const p = card.details!.portfolio;
  return shell(
    199,
    "PUBLIC REPOSITORIES",
    purple,
    card,
    trio(
      [
        [
          p.originals + p.forks,
          "Public",
          card.stats.publicLogin && p.originals + p.forks === 100
            ? "Last 100 by push"
            : "Owned repositories",
        ],
        [p.originals, "Originals", "Excluding forks"],
        [p.forks, "Forks", "Owned forks"],
      ],
      `Originals   ·   ${p.stars} stars   /   ${p.receivedForks} forks received`,
    ),
  );
}

export function renderLanguages(card: Card) {
  const { languages } = card.details!.portfolio;
  const total = languages.reduce((sum, l) => sum + l.percent, 0);
  const radius = 54,
    length = 2 * Math.PI * radius;
  let offset = 0,
    body = "";
  languages.forEach(({ name, percent }, i) => {
    const size = (length * percent) / total;
    const dash = Math.max(0, size - 1.1);
    const y = 59 + i * 23,
      color = colors[i];
    body += `<circle cx="92" cy="111" r="${radius}" fill="none" stroke="${color}" stroke-width="12" stroke-dasharray="${dash} ${length}" stroke-dashoffset="${-offset}" transform="rotate(-90 92 111)"/><circle cx="190" cy="${y - 5}" r="4" fill="${color}"/>`;
    body +=
      txt(204, y, clip(name, 16), 14.5) +
      txt(411, y, percent.toFixed(2) + "%", 14.5, dim, 400, "end", mono);
    offset += size;
  });
  const top = languages[0];
  if (top) {
    const short =
      top.name === "TypeScript"
        ? "TS"
        : top.name === "JavaScript"
          ? "JS"
          : clip(top.name, 5);
    body +=
      txt(92, 111, short, short.length > 3 ? 19 : 28, white, 700, "middle") +
      txt(92, 130, top.percent.toFixed(2) + "%", 13, dim, 400, "middle");
  } else
    body = txt(220, 116, "No public language data", 15, dim, 400, "middle");
  const title = card.stats.publicLogin
    ? "PRIMARY LANGUAGES BY REPO"
    : "MOST USED LANGUAGES";
  return shell(199, title, gold, card, body);
}

export function renderMonthly(card: Card) {
  const end = card.stats.days.at(-1)!.date;
  const year = end.slice(0, 4);
  const values = months.map(
    (_, i) =>
      card.stats.monthly[year + "-" + String(i + 1).padStart(2, "0")] ?? 0,
  );
  const high = Math.max(...values);
  const step = Math.max(1, Math.ceil(high / 5));
  let body = "";
  for (let i = 0; i <= 5; i++) {
    const y = 184 - i * 24.8;
    body +=
      `<path d="M41 ${y}H418" stroke="#2c2f49"/>` +
      txt(29, y + 4, i * step, 10.5, dim, 400, "end", mono);
  }
  values.forEach((n, i) => {
    const x = 55 + 31.9 * i,
      h = (124 * n) / (5 * step);
    body += txt(x, 205, months[i]!, 11.2, dim, 400, "middle", mono);
    if (i >= Number(end.slice(5, 7))) return;
    body += rect(
      x - 10,
      184 - h,
      20,
      Math.max(2, h),
      n === 0 ? "#555d7c" : n === high ? cyan : purple,
      3,
    );
    if (n) body += txt(x, 177 - h, n, 12, white, 700, "middle", mono);
  });
  return shell(226, "MONTHLY CONTRIBUTIONS", purple, card, body);
}

export function renderRecent(card: Card) {
  const { recent } = card.details!.portfolio;
  let body = "";
  recent.forEach(({ name, message, date }, i) => {
    const y = 61 + 45 * i;
    if (i + 1 < recent.length)
      body += `<path d="M26 ${y - 6}v46" stroke="${stroke}"/>`;
    body += `<circle cx="26" cy="${y - 5}" r="4" fill="${i ? purple : cyan}"/>`;
    body +=
      txt(40, y, shortDate(date), 12, dim, 400, "start", mono) +
      txt(107, y, clip(name, 29), 15, white, 700) +
      txt(107, y + 18, clip(message, 39), 13.5, dim);
  });
  if (!recent.length)
    body = txt(
      220,
      123,
      card.stats.publicLogin
        ? "No public pushes found"
        : "No public commits found",
      15,
      dim,
      400,
      "middle",
    );
  return shell(
    226,
    card.stats.publicLogin
      ? "RECENT REPOSITORY PUSHES"
      : "RECENT REPOSITORY ACTIVITY",
    rose,
    card,
    body,
  );
}

export function renderDashboard(card: Card) {
  const at = (x: number, y: number, render: (card: Card) => string) =>
    render(card).replace("<svg ", `<svg x="${x}" y="${y}" `);
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" width="900" height="987" viewBox="0 0 900 987" role="img">' +
    rect(0, 0, 900, 987, "#0d1117", 0) +
    at(0, 0, renderCard) +
    at(0, 320, renderStreak) +
    at(460, 320, renderLanguages) +
    at(0, 539, renderMonthly) +
    at(460, 539, renderRecent) +
    at(230, 785, renderRepos) +
    "</svg>"
  );
}

export const cards = {
  stats: renderCard,
  streak: renderStreak,
  languages: renderLanguages,
  monthly: renderMonthly,
  activity: renderRecent,
  repos: renderRepos,
  dashboard: renderDashboard,
};
