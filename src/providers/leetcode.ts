import { readFile } from "node:fs/promises";
import { ProviderError, username } from "../activity.js";
import { leetcodeUsername, type LeetcodeProfile } from "../leetcode.js";
import { classifyFailure } from "../reliability.js";

export interface LeetcodeProvider {
  source: "demo" | "file" | "github" | "live";
  load(now?: Date, login?: string): Promise<unknown>;
}

// Aggregates from reference/generator/design.cjs, not a history of submissions.
export const leetcodeDemo: LeetcodeProvider = {
  source: "demo",
  async load() {
    return {
      username: leetcodeUsername,
      observedAt: "2026-12-19T00:00:00Z",
      easy: 90,
      medium: 185,
      hard: 26,
      practice: { submissions: 711, activeDays: 152, longestStreak: 16 },
      contest: { rating: 1460, attended: 2 },
      badges: [50, 100],
    } satisfies LeetcodeProfile;
  },
};

export const localSnapshot = "local-only/leetcode.json";

export function leetcodeFile(path = localSnapshot): LeetcodeProvider {
  return {
    source: "file",
    async load() {
      try {
        return JSON.parse(await readFile(path, "utf8"));
      } catch {
        throw new ProviderError(true);
      }
    },
  };
}

// A public, owner-maintained feed. The caller never controls the URL.
// No LeetCode session, website automation or proxy is involved.
const feedUrl =
  "https://raw.githubusercontent.com/" +
  username +
  "/GitGlyph/main/data/leetcode.json";
export function leetcodeFeed(request: typeof fetch = fetch): LeetcodeProvider {
  return {
    source: "github",
    async load() {
      try {
        const response = await request(feedUrl, {
          signal: AbortSignal.timeout(5000),
          credentials: "omit",
          redirect: "error",
        });
        if (!response.ok) throw classifyFailure(response);
        // GitHub raw serves JSON as text/plain.
        if (
          !/^(application\/json|text\/plain)(;|$)/i.test(
            response.headers.get("content-type") ?? "",
          )
        )
          throw new ProviderError(true);
        return await response.json();
      } catch (error) {
        if (error instanceof ProviderError) throw error;
        if (error instanceof SyntaxError) throw new ProviderError(true);
        throw new ProviderError(true, "transport");
      }
    },
  };
}
