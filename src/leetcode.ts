import { z } from "zod";
import { count, ProviderError, yearDates } from "./activity.js";
import { streaks } from "./dashboard.js";

export const leetcodeUsername = "rahul_kumar000";
export const leetcodeLogin = z
  .string()
  .regex(/^[a-zA-Z0-9_][a-zA-Z0-9_-]{0,38}$/);

const practice = z.strictObject({
  submissions: count,
  activeDays: count.max(366),
  longestStreak: count.max(366),
});
const profile = z.strictObject({
  username: leetcodeLogin,
  observedAt: z.iso.datetime(),
  easy: count.max(99999),
  medium: count.max(99999),
  hard: count.max(99999),
  // The public profile reports aggregates. A feed can instead provide all
  // daily counts, oldest first, including zeroes, through observedAt (UTC).
  practice: z.union([practice, z.array(count).min(365).max(366)]).optional(),
  contest: z
    .strictObject({
      rating: z.number().min(0).max(99999).nullable(),
      attended: count.max(99999),
    })
    .optional(),
  badges: z.array(count.min(1).max(366)).max(4).optional(),
});

export type LeetcodeProfile = z.infer<typeof profile>;

export function calculateLeetcode(input: unknown, expected = leetcodeUsername) {
  const result = profile.safeParse(input);
  if (!result.success || result.data.username !== expected)
    throw new ProviderError(true);
  const {
    observedAt,
    easy,
    medium,
    hard,
    practice,
    contest,
    badges,
    username,
  } = result.data;
  const date = new Date(observedAt);
  const dates = yearDates(date);
  let summary = practice;
  if (Array.isArray(summary)) {
    if (summary.length !== dates.length) throw new ProviderError(true);
    const days = summary.map((contributionCount, i) => ({
      date: dates[i]!,
      contributionCount,
    }));
    const { total, longest } = streaks(days, dates[0]!);
    summary = {
      submissions: total,
      activeDays: summary.filter((n) => n > 0).length,
      longestStreak: longest,
    };
  }
  if (summary) {
    const { submissions, activeDays, longestStreak } = summary;
    // Each inactive day can separate at most two runs.
    if (
      activeDays > dates.length ||
      activeDays > submissions ||
      longestStreak > activeDays ||
      (submissions === 0) !== (activeDays === 0) ||
      (activeDays === 0) !== (longestStreak === 0) ||
      activeDays > longestStreak * (dates.length - activeDays + 1)
    )
      throw new ProviderError(true);
  }
  if (badges && new Set(badges).size !== badges.length)
    throw new ProviderError(true);
  return {
    username,
    observedAt,
    easy,
    medium,
    hard,
    solved: easy + medium + hard,
    practice: summary,
    contest,
    badges,
  };
}

export type LeetcodeStats = ReturnType<typeof calculateLeetcode>;
