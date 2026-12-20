import { dayMs, ProviderError } from "./activity.js";
import {
  calculateLeetcode,
  leetcodeUsername,
  type LeetcodeStats,
} from "./leetcode.js";
import type { LeetcodeProvider } from "./providers/leetcode.js";
import { createGuard, type Observe } from "./reliability.js";
import { cached } from "./service.js";

export const liveRefreshMs = 15 * 60_000;

export type LeetcodeCard = {
  stats: LeetcodeStats;
  state: "demo" | "live" | "snapshot" | "stale";
  fetchedAt: Date;
};

export function createLeetcodeService(
  provider: LeetcodeProvider,
  now = () => new Date(),
  observe: Observe = () => {},
  login = leetcodeUsername,
) {
  const guard = createGuard(now, observe);
  const demo = provider.source === "demo";
  const live = provider.source === "live";
  // The editor can replace a local file between any two requests.
  const ttl = live ? liveRefreshMs : provider.source === "file" ? 0 : 300_000;
  function age(stats: LeetcodeStats) {
    const ms = +now() - Date.parse(stats.observedAt);
    if (ms < -60_000 || ms >= 7 * dayMs) throw new ProviderError(true);
    return ms;
  }
  const get = cached<LeetcodeCard>(
    async (start) => {
      const stats = await guard(async () => {
        const values = calculateLeetcode(
          await provider.load(start, login),
          login,
        );
        if (!demo) age(values);
        return values;
      });
      const state = demo ? "demo" : live ? "live" : "snapshot";
      return { stats, fetchedAt: start, state };
    },
    now,
    observe,
    (card) => +card.fetchedAt + ttl,
    !live,
  );

  return async (): Promise<LeetcodeCard> => {
    const card = await get();
    if (demo) return card;
    // Re-reading the same file must never make old observations fresh.
    const elapsed = age(card.stats);
    if (elapsed >= dayMs) return { ...card, state: "stale" };
    if (card.state === "live" && elapsed >= liveRefreshMs)
      return { ...card, state: "snapshot" };
    return card;
  };
}
