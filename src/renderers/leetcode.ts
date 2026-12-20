import type { LeetcodeCard } from "../leetcode-service.js";
import { dim, white, stroke, mono, txt, rect, escapeXml } from "./activity.js";
import { leetcodeIcon } from "./leetcode-icon.js";

const gold = "#ffc482";
function panel(body: string) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="440" height="221" viewBox="0 0 440 221" role="img"><rect x=".5" y=".5" width="439" height="220" rx="14" fill="#121427" stroke="${stroke}"/>${body}</svg>`;
}
function status({ state, stats }: LeetcodeCard, y: number) {
  const date = new Date(stats.observedAt);
  const stamp =
    state === "demo"
      ? "DEMO · " +
        date
          .toLocaleDateString("en-GB", {
            timeZone: "UTC",
            day: "numeric",
            month: "short",
            year: "numeric",
          })
          .toUpperCase()
      : (state === "snapshot" ? "AS OF" : state.toUpperCase()) +
        " · " +
        date.toISOString().slice(0, 16).replace("T", " ") +
        " UTC";
  return txt(
    418,
    y,
    stamp,
    10.5,
    state === "stale" ? gold : dim,
    400,
    "end",
    mono,
  );
}

// Panel, ring, colors and row positions from reference/generator/design.cjs.
export function renderLeetcode(card: LeetcodeCard) {
  const { username, easy, medium, hard, solved } = card.stats;
  let body =
    leetcodeIcon +
    txt(53, 35, "LeetCode", 19, white, 700) +
    txt(
      418,
      29,
      "@" + username,
      username.length > 33 ? 10.5 : 12.5,
      dim,
      400,
      "end",
      mono,
    ) +
    status(card, 46) +
    txt(96, 133, solved, solved >= 10000 ? 25 : 34, white, 700, "middle") +
    txt(96, 153, "solved", 14, dim, 400, "middle");
  const levels = [
    ["Easy", easy, "#4edcca"],
    ["Medium", medium, "#ffc267"],
    ["Hard", hard, "#ff839c"],
  ] as const;
  const circumference = 2 * Math.PI * 58;
  let offset = 0;
  if (!solved)
    body += `<circle cx="96" cy="130" r="58" fill="none" stroke="${stroke}" stroke-width="12"/>`;
  levels.forEach(([label, value, color], i) => {
    const share = solved ? value / solved : 0;
    const arc = Math.max(0, share - 0.0018) * circumference;
    if (value)
      body += `<g><title>${escapeXml(label)} · ${value}</title><circle cx="96" cy="130" r="58" fill="none" stroke="${color}" stroke-width="12" stroke-dasharray="${arc} ${circumference}" stroke-dashoffset="${-offset}" transform="rotate(-90 96 130)"/></g>`;
    offset += share * circumference;
    const y = 84 + 44 * i;
    body +=
      txt(194, y, label, 15, color, 700) +
      txt(415, y, value, 16, white, 700, "end") +
      rect(194, y + 9, 221, 6, stroke, 3) +
      rect(194, y + 9, 221 * share, 6, color, 3);
  });
  return panel(body);
}

export function renderPractice(card: LeetcodeCard) {
  const { practice, contest, badges, observedAt } = card.stats;
  let body =
    txt(21, 31, "PRACTICE & CONTESTS", 11.5, gold, 700, "start", mono, 1.4) +
    status(card, 31);
  const n = contest?.attended;
  const rows = [
    ["Submissions in 12 months", practice?.submissions ?? "—"],
    ["Active days in 12 months", practice?.activeDays ?? "—"],
    [
      "Longest streak",
      practice
        ? practice.longestStreak +
          (practice.longestStreak === 1 ? " day" : " days")
        : "—",
    ],
    [
      "Contest rating" +
        (n === undefined
          ? ""
          : "  ·  " + n + (n === 1 ? " contest" : " contests")),
      contest?.rating == null
        ? "—"
        : Math.round(contest.rating).toLocaleString("en-US"),
    ],
  ] as const;
  rows.forEach(([label, value], i) => {
    const y = 65 + 32 * i;
    body +=
      txt(21, y, label, 15, dim) +
      txt(415, y, value, 17, white, 700, "end", mono);
  });
  const labels =
    badges?.map((n) => n + (n === 1 ? " Day" : " Days")).join("   /   ") || "—";
  body +=
    `<path d="M21 178H418" stroke="${stroke}"/>` +
    txt(21, 204, observedAt.slice(0, 4) + " badges", 14, dim) +
    txt(418, 204, labels, labels.length > 32 ? 11.5 : 14, gold, 700, "end");
  return panel(body);
}

export function leetcodeUnavailable(practice: boolean) {
  return panel(
    txt(
      220,
      117,
      practice ? "Practice stats unavailable" : "LeetCode stats unavailable",
      18,
      dim,
      600,
      "middle",
    ),
  );
}

export const leetcodeCards = {
  leetcode: renderLeetcode,
  practice: renderPractice,
};
