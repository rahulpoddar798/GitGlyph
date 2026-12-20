import { z } from "zod";
import {
  type ActivityProvider,
  count,
  githubLogin,
  ProviderError,
  yearDates,
} from "../activity.js";
import { portfolio, streaks } from "../dashboard.js";
import { classifyFailure } from "../reliability.js";
import { parsePublicCalendar } from "./cli.js";

const repositories = z
  .array(
    z.object({
      name: z.string().min(1).max(160),
      owner: z.object({ login: githubLogin }),
      private: z.literal(false),
      fork: z.boolean(),
      language: z.string().min(1).max(160).nullable(),
      pushed_at: z.iso.datetime({ offset: true }).nullable(),
      stargazers_count: count,
      forks_count: count,
    }),
  )
  .max(100);

// Signed-out requests only. A REST quota pause must leave the calendar usable.
export function publicGithub(request: typeof fetch = fetch): ActivityProvider {
  const resumeAt = { calendar: 0, repos: 0 };
  async function read(source: keyof typeof resumeAt, url: string, now: Date) {
    const remaining = resumeAt[source] - +now;
    if (remaining > 0) throw new ProviderError(true, "limited", remaining);
    try {
      const response = await request(url, {
        credentials: "omit",
        redirect: "error",
        signal: AbortSignal.timeout(6000),
        headers: { "Accept-Language": "en-US", "User-Agent": "GitGlyph" },
      });
      if (response.status === 404) throw new ProviderError(false, "not-found");
      if (!response.ok) {
        const failure = classifyFailure(response, +now);
        if (failure.retryAfterMs)
          resumeAt[source] = +now + failure.retryAfterMs;
        throw failure;
      }
      return await response.text();
    } catch (error) {
      if (error instanceof ProviderError) throw error;
      throw new ProviderError(true, "transport");
    }
  }
  return {
    mode: "live",
    async load(login, now) {
      const validated = githubLogin.safeParse(login);
      if (!validated.success) throw new ProviderError(false);
      const publicLogin = validated.data;
      // Explicit from/to parameters select a calendar year on GitHub.
      // The unqualified view covers the trailing year, including both endpoints.
      const calendar = parsePublicCalendar(
        await read(
          "calendar",
          "https://github.com/users/" + publicLogin + "/contributions",
          now,
        ),
      );
      const dates = yearDates(now);
      const days = dates.map((date) => {
        const value = count.safeParse(calendar.get(date));
        if (!value.success) throw new ProviderError(true);
        return { date, contributionCount: value.data };
      });
      return { publicLogin, days, windowStreak: streaks(days, dates[0]!) };
    },
    async loadDetails(snapshot, now) {
      const login = snapshot.publicLogin;
      if (login === undefined || !githubLogin.safeParse(login).success)
        throw new ProviderError(false);
      const raw = await read(
        "repos",
        "https://api.github.com/users/" +
          login +
          "/repos?type=owner&sort=pushed&direction=desc&per_page=100",
        now,
      );
      let data: unknown;
      try {
        data = JSON.parse(raw);
      } catch {
        throw new ProviderError(true);
      }
      const parsed = repositories.safeParse(data);
      if (
        !parsed.success ||
        parsed.data.some((repo) => repo.owner.login !== login)
      )
        throw new ProviderError(true);
      const repos = parsed.data.map((repo) => ({
        name: repo.name,
        isFork: repo.fork,
        stars: repo.stargazers_count,
        forks: repo.forks_count,
        // A repository contributes one vote for its primary language.
        languages: repo.language ? [{ name: repo.language, size: 1 }] : [],
        latest: repo.pushed_at
          ? {
              date: repo.pushed_at,
              message:
                (repo.fork ? "Fork" : "Original") +
                (repo.language ? " · " + repo.language : ""),
            }
          : undefined,
      }));
      return { streak: snapshot.windowStreak, portfolio: portfolio(repos) };
    },
  };
}
