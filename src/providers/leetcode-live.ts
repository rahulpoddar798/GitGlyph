import { z } from "zod";
import { count, dayMs, ProviderError, yearDates } from "../activity.js";
import { leetcodeUsername, type LeetcodeProfile } from "../leetcode.js";
import { classifyFailure } from "../reliability.js";
import type { LeetcodeProvider } from "./leetcode.js";

// Only the configured public handle is sent. No user-provided URL, cookies or keys.
const root = "https://leetcode-stats.tashif.codes/" + leetcodeUsername;
const urls = {
  stats: root + "/stats",
  badges: root + "/badges",
  contest:
    "https://leetpulse-api.vercel.app/api/leetcode/contest/" + leetcodeUsername,
};
const identity = z.object({
  status: z.literal("success"),
  platform: z.literal("leetcode"),
  username: z.literal(leetcodeUsername),
});
const profile = identity.extend({
  submissionCalendar: z.unknown(),
  data: z.object({
    totalSolved: count,
    byDifficulty: z.object({ easy: count, medium: count, hard: count }),
  }),
});
const calendar = z.record(z.string().regex(/^[1-9]\d{8,9}$/), count);
const awards = identity.extend({
  data: z.object({
    list: z.array(z.object({ name: z.string().max(160) })).max(1000),
  }),
});
const contests = z.object({
  contestRanking: z
    .object({
      rating: z.number().min(0).max(99999),
      attendedContestsCount: count.max(99999),
    })
    .nullable(),
  contestHistory: z.array(z.object({ attended: z.boolean() })).max(5000),
});

// The stats service supplies a sparse map keyed by UTC midnight in seconds.
// Only a valid map can imply that an omitted day had zero submissions.
function dailyCounts(input: unknown, end: Date) {
  const parsed = calendar.safeParse(input);
  if (!parsed.success) return;
  const rows = parsed.data;
  const keys = Object.keys(rows);
  if (
    keys.length > 5000 ||
    keys.some((key) => (+key * 1000) % dayMs !== 0 || +key * 1000 > +end)
  )
    return;
  return yearDates(end).map((day) => rows[String(Date.parse(day) / 1000)] ?? 0);
}

function contestStats(input: unknown) {
  const parsed = contests.safeParse(input);
  if (!parsed.success) return;
  const { contestRanking, contestHistory } = parsed.data;
  const attended = contestHistory.filter((entry) => entry.attended).length;
  if (contestRanking)
    return {
      rating: contestRanking.rating,
      attended: contestRanking.attendedContestsCount,
    };
  // An individual contest's history score is not the current rating.
  return { rating: null, attended };
}

function dayBadges(input: unknown, year: number) {
  const parsed = awards.safeParse(input);
  if (!parsed.success) return;
  const result = new Set<number>();
  for (const { name } of parsed.data.data.list) {
    const match = /^([1-9]\d{0,2}) Days Badge (\d{4})$/.exec(name);
    if (match && Number(match[2]) === year && Number(match[1]) <= 366)
      result.add(Number(match[1]));
  }
  return [...result].sort((a, b) => a - b).slice(-4);
}

export function leetcodeLive(request: typeof fetch = fetch): LeetcodeProvider {
  const retryAt = { stats: 0, badges: 0, contest: 0 };
  async function read(key: keyof typeof urls, now: Date) {
    const remaining = retryAt[key] - +now;
    if (remaining > 0) throw new ProviderError(true, "limited", remaining);
    try {
      const res = await request(urls[key], {
        signal: AbortSignal.timeout(key === "stats" ? 5000 : 3000),
        credentials: "omit",
        redirect: "error",
      });
      if (!res.ok) {
        const error = classifyFailure(res, +now);
        if (error.retryAfterMs) retryAt[key] = +now + error.retryAfterMs;
        throw error;
      }
      if (
        !/^application\/json(?:;|$)/i.test(
          res.headers.get("content-type") ?? "",
        )
      )
        throw new ProviderError(true);
      const seconds = Number(res.headers.get("age"));
      if (!Number.isSafeInteger(seconds) || seconds < 0 || seconds >= 86400)
        throw new ProviderError(true);
      const body: unknown = await res.json();
      return { body, observedAt: new Date(+now - seconds * 1000) };
    } catch (error) {
      if (error instanceof ProviderError) throw error;
      throw new ProviderError(
        true,
        error instanceof SyntaxError ? "invalid" : "transport",
      );
    }
  }
  return {
    source: "live",
    async load(now = new Date()) {
      const { body, observedAt } = await read("stats", now);
      const parsed = profile.safeParse(body);
      if (!parsed.success) throw new ProviderError(true);
      const {
        data: { totalSolved, byDifficulty },
        submissionCalendar,
      } = parsed.data;
      if (
        byDifficulty.easy + byDifficulty.medium + byDifficulty.hard !==
        totalSolved
      )
        throw new ProviderError(true);
      const [badges, contest] = await Promise.all([
        read("badges", now)
          .then((r) => dayBadges(r.body, observedAt.getUTCFullYear()))
          .catch(() => undefined),
        read("contest", now)
          .then((r) => contestStats(r.body))
          .catch(() => undefined),
      ]);
      return {
        username: leetcodeUsername,
        observedAt: observedAt.toISOString(),
        ...byDifficulty,
        practice: dailyCounts(submissionCalendar, observedAt),
        contest,
        badges,
      } satisfies LeetcodeProfile;
    },
  };
}
