import { z } from "zod";
import type { Details, Streak } from "./dashboard.js";

export const username = "rahulpoddar798";
export const githubLogin = z
  .string()
  .max(39)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/i)
  .toLowerCase();
export const count = z.int().nonnegative().max(2147483647);
export const dailyRecord = z.object({
  date: z.iso.date(),
  contributionCount: count,
});
export type Day = z.infer<typeof dailyRecord>;
export type Snapshot = {
  publishedAt?: string;
  details?: Details;
  account?: { id: string; created: string };
  days: Day[];
} & (
  | {
      publicLogin?: never;
      commits: number;
      pullRequests: number;
      repositories: number;
    }
  | {
      publicLogin: string;
      windowStreak: Streak;
      commits?: never;
      pullRequests?: never;
      repositories?: never;
    }
);
export interface ActivityProvider {
  readonly mode: "demo" | "live";
  load(login: string, now: Date): Promise<Snapshot>;
  loadDetails(snapshot: Snapshot, now: Date): Promise<Details>;
}

export class ProviderError extends Error {
  constructor(
    readonly transient: boolean,
    readonly reason:
      "invalid" | "transport" | "limited" | "not-found" = "invalid",
    readonly retryAfterMs = 0,
  ) {
    super("Activity unavailable");
  }
}

export const dayMs = 86400000;
export function isoDay(date: Date) {
  return date.toISOString().slice(0, 10);
}

// End date inclusive. On Feb 29 the previous year's anniversary is Feb 28.
export function yearDates(end: Date): string[] {
  const year = end.getUTCFullYear();
  const month = end.getUTCMonth();
  const day = end.getUTCDate();
  const last = Date.UTC(year, month, day);
  const anniversary = month === 1 && day === 29 ? 28 : day;
  const first = Date.UTC(year - 1, month, anniversary) + dayMs;
  return Array.from({ length: (last - first) / dayMs + 1 }, (_, i) =>
    isoDay(new Date(first + i * dayMs)),
  );
}

// Providers supply one row per day in UTC order. Missing rows are not zeroes.
export function calculate(snapshot: Snapshot) {
  let contributions = 0;
  let activeDays = 0;
  let peak: Day | undefined;
  const monthly: Record<string, number> = {};
  for (const day of snapshot.days) {
    const n = day.contributionCount;
    const month = day.date.slice(0, 7);
    monthly[month] = (monthly[month] ?? 0) + n;
    contributions += n;
    if (n > 0) {
      activeDays++;
      if (!peak || n > peak.contributionCount) peak = day;
    }
  }
  return { ...snapshot, contributions, activeDays, peak, monthly };
}

export type Stats = ReturnType<typeof calculate>;
