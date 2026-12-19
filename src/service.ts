import {
  calculate,
  ProviderError,
  type ActivityProvider,
  type Stats,
  username,
  isoDay,
} from "./activity.js";

import type { Details } from "./dashboard.js";
import { createGuard, type Observe } from "./reliability.js";
export type Card = {
  details?: Details;
  stats: Stats;
  state: "live" | "stale" | "demo";
  fetchedAt: Date;
};

export const ttlMs = 15 * 60 * 1000;
const maxAgeMs = 24 * 60 * 60 * 1000;
export const staleAfterMs = 90 * 60_000;
const publishIntervalMs = 30 * 60_000;
const publishedTtlMs = 5 * 60_000;
const recheckMs = 2 * 60_000;

// A cold start can read an old snapshot just before the next publish.
// Once an update is due, let the next visitor check again within two minutes.
export function cacheUntil(card: Card) {
  const fetched = card.fetchedAt.getTime();
  if (!card.stats.publishedAt) return fetched + ttlMs;
  const due = Date.parse(card.stats.publishedAt) + publishIntervalMs;
  return Math.min(fetched + publishedTtlMs, Math.max(due, fetched + recheckMs));
}

// One allowed login, one cache slot. Each instance is bound to one data source.
function cached(
  load: (start: Date) => Promise<Card>,
  now: () => Date,
  observe: Observe,
) {
  let lastGood: Card | undefined;
  let pending: Promise<Card> | undefined;

  async function refresh(start: Date): Promise<Card> {
    try {
      const card = await load(start);
      if (card.state !== "stale") lastGood = card;
      return card;
    } catch (error) {
      if (
        error instanceof ProviderError &&
        error.transient &&
        lastGood?.state === "live" &&
        now().getTime() - lastGood.fetchedAt.getTime() < maxAgeMs
      ) {
        return { ...lastGood, state: "stale" };
      }
      if (error instanceof ProviderError && !error.transient)
        lastGood = undefined;
      throw error;
    }
  }

  return async function getCard(): Promise<Card> {
    const start = now();
    if (
      lastGood &&
      isoDay(lastGood.fetchedAt) === isoDay(start) &&
      start.getTime() < cacheUntil(lastGood)
    ) {
      observe("hit");
      return lastGood;
    }
    if (pending) observe("joined");
    pending ??= refresh(start).finally(() => {
      pending = undefined;
    });
    return pending;
  };
}

export function createService(
  provider: ActivityProvider,
  now: () => Date = () => new Date(),
  observe: Observe = () => {},
) {
  const guarded = createGuard(now, observe);
  const getBase = cached(
    async (start) => ({
      stats: calculate(await guarded(() => provider.load(username, start))),
      state: provider.mode,
      fetchedAt: start,
    }),
    now,
    observe,
  );
  const getDetails = cached(
    async () => {
      const card = await getBase();
      if (card.state === "stale") throw new ProviderError(true);
      const details = await guarded(() =>
        provider.loadDetails(card.stats, card.fetchedAt),
      );
      return { ...card, details };
    },
    now,
    observe,
  );
  return async (includeDetails = false): Promise<Card> => {
    const card = await (includeDetails ? getDetails() : getBase());
    if (!card.stats.publishedAt) return card;
    const age = now().getTime() - Date.parse(card.stats.publishedAt);
    if (age >= maxAgeMs) throw new ProviderError(true);
    if (age >= staleAfterMs) return { ...card, state: "stale" };
    return card;
  };
}
