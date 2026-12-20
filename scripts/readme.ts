import { mkdir, writeFile } from "node:fs/promises";
import { calculate, yearDates } from "../src/activity.js";
import { streaks } from "../src/dashboard.js";
import { calculateLeetcode } from "../src/leetcode.js";
import { cards } from "../src/renderers/dashboard.js";
import { leetcodeCards } from "../src/renderers/leetcode.js";
import type { Card } from "../src/service.js";
import type { LeetcodeCard } from "../src/leetcode-service.js";

// Fictional, reproducible previews. Never request these handles from a provider.
export async function writeReadmePreviews() {
  const fetchedAt = new Date("2026-12-15T12:00:00Z");
  let seed = 42;
  const days = yearDates(fetchedAt).map((date, index) => {
    seed = (seed * 16807) % 2147483647;
    const weekend = [0, 6].includes(new Date(date).getUTCDay());
    const active = index >= 358 || seed % 100 < (weekend ? 35 : 78);
    return { date, contributionCount: active ? 1 + (seed % 17) : 0 };
  });
  const streak = streaks(days, days[0]!.date);
  const github: Card = {
    state: "demo",
    fetchedAt,
    stats: calculate({ publicLogin: "demo-dev", days, windowStreak: streak }),
    details: {
      streak,
      portfolio: {
        originals: 20,
        forks: 4,
        stars: 128,
        receivedForks: 19,
        languages: [
          { name: "TypeScript", percent: 45 },
          { name: "Python", percent: 25 },
          { name: "Go", percent: 15 },
          { name: "JavaScript", percent: 10 },
          { name: "Rust", percent: 5 },
        ],
        recent: [
          {
            name: "palette-kit",
            date: "2026-12-15",
            message: "Original · TypeScript",
          },
          {
            name: "trail-maps",
            date: "2026-12-14",
            message: "Original · Python",
          },
          { name: "tiny-cache", date: "2026-12-12", message: "Original · Go" },
          {
            name: "pixel-lab",
            date: "2026-12-10",
            message: "Fork · JavaScript",
          },
        ],
      },
    },
  };
  const username = "demo_dev";
  const leetcode: LeetcodeCard = {
    state: "demo",
    fetchedAt,
    stats: calculateLeetcode(
      {
        username,
        observedAt: fetchedAt.toISOString(),
        easy: 96,
        medium: 134,
        hard: 26,
        practice: { submissions: 582, activeDays: 168, longestStreak: 24 },
        contest: { rating: 1642, attended: 12 },
        badges: [50, 100],
      },
      username,
    ),
  };
  const directory = "examples/readme";
  await mkdir(directory, { recursive: true });
  for (const [name, render] of Object.entries(cards))
    await writeFile(`${directory}/${name}.svg`, render(github));
  for (const [name, render] of Object.entries(leetcodeCards))
    await writeFile(`${directory}/${name}.svg`, render(leetcode));
}
