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
  cacheMs?: number;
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
  if (!card.stats.publishedAt) return fetched + (card.cacheMs ?? ttlMs);
  const due = Date.parse(card.stats.publishedAt) + publishIntervalMs;
  return Math.min(
    fetched + Math.min(publishedTtlMs, card.cacheMs ?? ttlMs),
    Math.max(due, fetched + recheckMs),
  );
}

// A bounded LRU of services. Each handle has its own in-flight and last-good data.
export function perAccount<T>(create: (login: string) => T, limit = 128) {
  const entries = new Map<string, T>();
  return (login: string) => {
    const service = entries.get(login) ?? create(login);
    entries.delete(login);
    entries.set(login, service);
    if (entries.size > limit) entries.delete(entries.keys().next().value!);
    return service;
  };
}

export function cached<
  T extends { fetchedAt: Date; state: Card["state"] | "snapshot" },
>(
  load: (start: Date) => Promise<T>,
  now: () => Date,
  observe: Observe,
  expires: (card: T) => number,
  expireAtMidnight = true,
) {
  let lastGood: T | undefined;
  let pending: Promise<T> | undefined;

  async function refresh(start: Date): Promise<T> {
    try {
      const card = await load(start);
      if (card.state !== "stale") lastGood = card;
      return card;
    } catch (error) {
      if (
        error instanceof ProviderError &&
        error.transient &&
        (lastGood?.state === "live" || lastGood?.state === "snapshot") &&
        now().getTime() - lastGood.fetchedAt.getTime() < maxAgeMs
      ) {
        return { ...lastGood, state: "stale" };
      }
      if (error instanceof ProviderError && !error.transient)
        lastGood = undefined;
      throw error;
    }
  }

  return async function getCard(): Promise<T> {
    const start = now();
    if (
      lastGood &&
      (!expireAtMidnight || isoDay(lastGood.fetchedAt) === isoDay(start)) &&
      start.getTime() < expires(lastGood)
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
  cacheMs = ttlMs,
  login = username,
) {
  const guarded = createGuard(now, observe);
  const publicRepos = createGuard(now, observe);
  const getBase = cached<Card>(
    async (start) => ({
      stats: calculate(await guarded(() => provider.load(login, start))),
      state: provider.mode,
      fetchedAt: start,
      cacheMs,
    }),
    now,
    observe,
    cacheUntil,
  );
  const getDetails = cached<Card>(
    async () => {
      const card = await getBase();
      if (card.state === "stale") throw new ProviderError(true);
      const load = card.stats.publicLogin ? publicRepos : guarded;
      const details = await load(() =>
        provider.loadDetails(
          card.stats,
          card.stats.publicLogin ? now() : card.fetchedAt,
        ),
      );
      return { ...card, details };
    },
    now,
    observe,
    cacheUntil,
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

// Separate caches keep a GitHub calendar and its repository details together.
// A failed detail query must not prevent the independent calendar from loading.
export function withBackup(
  primary: ReturnType<typeof createService>,
  backup: ReturnType<typeof createService>,
  now: () => Date,
) {
  const retryAt = { base: 0, details: 0 };
  const previous = new Map<string, Card>();
  return async (includeDetails = false): Promise<Card> => {
    const key = includeDetails ? "details" : "base";
    if (+now() >= retryAt[key]) {
      try {
        const card = await primary(includeDetails);
        if (card.state === "live") {
          previous.set(key, card);
          return card;
        }
        retryAt[key] = +now() + 30_000;
      } catch (error) {
        if (!(error instanceof ProviderError)) throw error;
        retryAt[key] = +now() + Math.max(30_000, error.retryAfterMs);
      }
    }
    const last = previous.get(key);
    const stale =
      last && +now() - +last.fetchedAt < maxAgeMs
        ? { ...last, state: "stale" as const }
        : undefined;
    try {
      const saved = await backup(includeDetails);
      if (
        stale &&
        saved.stats.publishedAt &&
        +stale.fetchedAt >= Date.parse(saved.stats.publishedAt)
      )
        return stale;
      return saved;
    } catch (error) {
      if (stale && error instanceof ProviderError) return stale;
      throw error;
    }
  };
}
