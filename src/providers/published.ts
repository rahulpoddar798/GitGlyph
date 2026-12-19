import { z } from "zod";
import {
  type ActivityProvider,
  count,
  dailyRecord,
  dayMs,
  ProviderError,
  username,
  yearDates,
} from "../activity.js";
import type { Card } from "../service.js";
import { classifyFailure } from "../reliability.js";

const dataUrl = "https://rahulpoddar798.github.io/GitGlyph/api/snapshot.json";
const label = z.string().min(1).max(160);
const publication = z
  .strictObject({
    version: z.literal(1),
    login: z.literal(username),
    publishedAt: z.iso.datetime(),
    days: z.array(dailyRecord).min(365).max(366),
    contributions: count,
    commits: count,
    pullRequests: count,
    repositories: count,
    details: z.strictObject({
      streak: z.strictObject({
        total: count,
        since: z.iso.date(),
        current: count,
        longest: count,
        start: z.iso.date().optional(),
        end: z.iso.date().optional(),
      }),
      portfolio: z.strictObject({
        originals: count,
        forks: count,
        stars: count,
        receivedForks: count,
        languages: z
          .array(
            z.strictObject({
              name: label,
              percent: z.number().min(0).max(100),
            }),
          )
          .max(6),
        recent: z
          .array(
            z.strictObject({
              name: label,
              date: z.iso.datetime({ offset: true }),
              message: z.string().max(160),
            }),
          )
          .max(4),
      }),
    }),
  })
  .refine((data) => {
    const dates = yearDates(new Date(data.publishedAt));
    const { portfolio, streak } = data.details;
    return (
      dates.length === data.days.length &&
      data.days.every((day, i) => day.date === dates[i]) &&
      data.days.reduce((n, d) => n + d.contributionCount, 0) ===
        data.contributions &&
      portfolio.originals + portfolio.forks === data.repositories &&
      streak.total >= data.contributions &&
      streak.current <= streak.longest &&
      (streak.longest === 0 || Boolean(streak.start && streak.end))
    );
  });

// Select only fields used by public cards. Never serialize the provider or raw GraphQL data.
export function serializePublicCard(card: Card) {
  if (card.state !== "live" || !card.details)
    throw Error("Only a complete fresh card can be published");
  const { days, contributions, commits, pullRequests, repositories } =
    card.stats;
  const { portfolio, streak } = card.details;
  const recent = portfolio.recent.map(({ name, date, message }) => ({
    name,
    date,
    message: Array.from(message).slice(0, 70).join(""),
  }));
  const result = publication.safeParse({
    version: 1,
    login: username,
    publishedAt: card.fetchedAt.toISOString(),
    days,
    contributions,
    commits,
    pullRequests,
    repositories,
    details: { streak, portfolio: { ...portfolio, recent } },
  });
  if (!result.success) throw Error("Public snapshot validation failed");
  return JSON.stringify(result.data);
}

export function published(request: typeof fetch = fetch): ActivityProvider {
  return {
    mode: "live",
    async load(login, now) {
      if (login !== username) throw new ProviderError(false);
      try {
        const res = await request(dataUrl, {
          redirect: "error",
          credentials: "omit",
          signal: AbortSignal.timeout(5000),
        });
        if (!res.ok) throw classifyFailure(res);
        if (!res.headers.get("content-type")?.includes("application/json"))
          throw new ProviderError(true);
        const data = publication.safeParse(await res.json());
        if (!data.success) throw new ProviderError(true);
        const age = now.getTime() - Date.parse(data.data.publishedAt);
        if (age < -60000 || age >= dayMs) throw new ProviderError(true);
        return data.data;
      } catch (e) {
        if (e instanceof ProviderError) throw e;
        throw new ProviderError(true, "transport");
      }
    },
    async loadDetails(snapshot) {
      if (!snapshot.details) throw new ProviderError(true);
      return snapshot.details;
    },
  };
}
