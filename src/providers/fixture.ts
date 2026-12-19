import { type ActivityProvider, count, yearDates } from "../activity.js";
import { streaks } from "../dashboard.js";

// Nonzero days transcribed from reference/generator/design.cjs (19 Dec 2026).
const recorded: Record<string, number> = {
  "2026-05-16": 4,
  "2026-05-17": 28,
  "2026-05-18": 6,
  "2026-05-20": 4,
  "2026-05-27": 8,
  "2026-06-06": 1,
  "2026-06-08": 1,
  "2026-07-14": 1,
  "2026-07-17": 4,
  "2026-09-12": 1,
  "2026-09-23": 40,
  "2026-10-07": 6,
  "2026-10-19": 2,
  "2026-10-21": 8,
  "2026-10-24": 3,
  "2026-11-02": 8,
  "2026-11-06": 4,
  "2026-11-25": 1,
  "2026-11-26": 14,
  "2026-11-28": 1,
  "2026-12-09": 2,
  "2026-12-12": 1,
};

export const fixture: ActivityProvider = {
  mode: "demo",
  async load() {
    const days = yearDates(new Date("2026-12-19")).map((date) => ({
      date,
      contributionCount: count.parse(recorded[date] ?? 0),
    }));
    return { days, commits: 122, pullRequests: 4, repositories: 14 };
  },
  async loadDetails({ days }) {
    // The reference includes an all-time total but no earlier day-by-day records.
    const streak = streaks(days, "2024-09-04");
    return {
      streak: { ...streak, total: 151 },
      portfolio: {
        originals: 9,
        forks: 5,
        stars: 0,
        receivedForks: 1,
        languages: [
          { name: "TypeScript", percent: 50.84 },
          { name: "JavaScript", percent: 42.3 },
          { name: "CSS", percent: 3.51 },
          { name: "Cypher", percent: 1.99 },
          { name: "TeX", percent: 1.03 },
          { name: "HTML", percent: 0.34 },
        ],
        recent: [
          {
            date: "2026-12-13",
            name: "Campaign Agent",
            message: "Completed the agent and evaluator",
          },
          {
            date: "2026-12-09",
            name: "CareerPulse",
            message: "Created the repository",
          },
          {
            date: "2026-11-26",
            name: "VedaAI",
            message: "Merged the transparency UI update",
          },
          {
            date: "2026-10-24",
            name: "Atmos",
            message: "Updated browser tests and CI",
          },
        ],
      },
    };
  },
};
