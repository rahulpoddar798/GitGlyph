import { z } from "zod";
import { classifyFailure } from "../reliability.js";
import {
  type ActivityProvider,
  ProviderError,
  count,
  dayMs,
  username,
  dailyRecord,
  yearDates,
} from "../activity.js";
import { cliGraphql, publicDays } from "./cli.js";
import { portfolio, streaks } from "../dashboard.js";
import { inventoryQuery, parseInventory } from "./inventory.js";

const query = `query Activity($login:String!, $from:DateTime!, $to:DateTime!, $prs:String!) {
  user(login:$login) {
    id createdAt
    repositories(first:1, privacy:PUBLIC, ownerAffiliations:[OWNER]) { totalCount }
    contributionsCollection(from:$from,to:$to) {
      totalCommitContributions
      restrictedContributionsCount
      contributionCalendar {
        totalContributions
        weeks { contributionDays { date contributionCount } }
      }
    }
  }
  search(query:$prs, type:ISSUE, first:1) { issueCount }
}`;

const collectionSchema = z.object({
  restrictedContributionsCount: count,
  contributionCalendar: z.object({
    totalContributions: count,
    weeks: z
      .array(z.object({ contributionDays: z.array(dailyRecord).min(1).max(7) }))
      .max(54),
  }),
});
const payload = z.object({
  user: z.object({
    id: z.string().min(1),
    createdAt: z.iso.datetime(),
    repositories: z.object({ totalCount: count }),
    contributionsCollection: collectionSchema.extend({
      totalCommitContributions: count,
    }),
  }),
  search: z.object({ issueCount: count }),
});

const envelope = z.object({
  errors: z.array(z.object({ type: z.string().optional() })).optional(),
  // An errors-only response is valid GraphQL. Validate the payload after errors.
  data: z.unknown().optional(),
});

function unwrap(json: unknown, headers: Headers) {
  const result = envelope.safeParse(json);
  if (!result.success) throw new ProviderError(true);
  const { errors, data } = result.data;
  if (errors?.length) {
    const permanent = errors.some((e) =>
      ["FORBIDDEN", "NOT_FOUND", "UNAUTHORIZED"].includes(e.type ?? ""),
    );
    if (permanent) throw new ProviderError(false);
    if (errors.some((e) => e.type === "RATE_LIMITED"))
      throw classifyFailure({ status: 429, headers });
    throw new ProviderError(true);
  }

  return data;
}

function validatedDays(
  collection: z.infer<typeof collectionSchema>,
  dates: string[],
) {
  const calendar = collection.contributionCalendar;
  const days = calendar.weeks.flatMap((week) => week.contributionDays);
  if (
    days.length !== dates.length ||
    days.some((day, i) => day.date !== dates[i]) ||
    days.reduce((sum, day) => sum + day.contributionCount, 0) !==
      calendar.totalContributions
  )
    throw new ProviderError(true);

  return days;
}

// Use disjoint rolling windows so the boundary between this year and prior years is counted once.
export function historyRanges(created: string, first: string) {
  const ranges: string[][] = [];
  let end = Date.parse(first) - dayMs;
  while (end >= Date.parse(created)) {
    const dates = yearDates(new Date(end)).filter((date) => date >= created);
    if (ranges.length >= 25 || !dates.length) throw new ProviderError(false);
    ranges.unshift(dates);
    end = Date.parse(dates[0]!) - dayMs;
  }
  return ranges;
}

export function github(
  token: string,
  request: typeof fetch = fetch,
  timeoutMs = 5000,
  verify?: typeof publicDays,
  auth: "token" | "actions" | "public-read" = "token",
): ActivityProvider {
  return createGithub(
    async (body) => {
      if (!token.trim()) throw new ProviderError(false);
      return request("https://api.github.com/graphql", {
        method: "POST",
        redirect: "error",
        signal: AbortSignal.timeout(timeoutMs),
        headers: {
          Authorization: "Bearer " + token,
          "Content-Type": "application/json",
        },
        body,
      });
    },
    verify,
    auth,
  );
}

export function liveProvider(env: NodeJS.ProcessEnv = process.env) {
  if (env.GITHUB_AUTH === "actions") {
    if (
      env.GITHUB_ACTIONS !== "true" ||
      env.GITHUB_REPOSITORY?.toLowerCase() !== "rahulpoddar798/gitglyph" ||
      env.GITHUB_REF !== "refs/heads/main"
    )
      throw new Error("The scheduled publisher runs on GitGlyph main only");
    return github(env.GITHUB_TOKEN ?? "", fetch, 10000, publicDays, "actions");
  }
  if (env.GITHUB_AUTH === "cli")
    return createGithub((body) => cliGraphql(body, 5000), publicDays, "cli");
  if (env.GITHUB_AUTH && env.GITHUB_AUTH !== "token")
    throw new Error("Unknown GITHUB_AUTH");
  return github(env.GITHUB_TOKEN ?? "", fetch, 5000, publicDays);
}

export function createGithub(
  send: (body: string) => Promise<Response>,
  verify?: typeof publicDays,
  auth: "token" | "cli" | "actions" | "public-read" = "token",
): ActivityProvider {
  async function execute(query: string, variables: Record<string, string>) {
    try {
      const response = await send(JSON.stringify({ query, variables }));
      if (!response.ok) throw classifyFailure(response);
      // GitHub documents read:user (also included by user) as the private
      // contribution scope. The local CLI path uses anonymous counts for every date.
      const scopes = response.headers.get("x-oauth-scopes");
      const allowed =
        auth === "cli" && verify ? ["", "gist", "read:org", "repo"] : [""];
      // Installation and fine-grained tokens can lack the classic OAuth
      // header. Always cross-check the signed-out calendar on these paths.
      const verifiedTransport = auth === "actions" || auth === "public-read";
      if (
        (verifiedTransport && !verify) ||
        (scopes === null
          ? !verifiedTransport
          : scopes.split(",").some((scope) => !allowed.includes(scope.trim())))
      )
        throw new ProviderError(false);
      return unwrap(await response.json(), response.headers);
    } catch (error) {
      if (error instanceof ProviderError) throw error;
      throw new ProviderError(
        true,
        error instanceof SyntaxError ? "invalid" : "transport",
      );
    }
  }
  return {
    mode: "live",
    async load(login, now) {
      // The authenticated publisher is paired with a single signed-out calendar.
      if (login !== username) throw new ProviderError(false);
      const dates = yearDates(now);
      const raw = await execute(query, {
        login,
        from: dates[0] + "T00:00:00Z",
        to: now.toISOString(),
        prs: "is:pr is:public author:" + login,
      });
      const parsed = payload.safeParse(raw);
      if (!parsed.success) throw new ProviderError(true);
      const { user, search } = parsed.data;
      let days = validatedDays(user.contributionsCollection, dates);
      if (verify) days = await verify(days);
      else if (user.contributionsCollection.restrictedContributionsCount)
        throw new ProviderError(false);
      return {
        account: { id: user.id, created: user.createdAt.slice(0, 10) },
        days,
        commits: user.contributionsCollection.totalCommitContributions,
        repositories: user.repositories.totalCount,
        pullRequests: search.issueCount,
      };
    },
    async loadDetails(snapshot, now) {
      if (
        snapshot.publicLogin !== undefined ||
        !snapshot.account ||
        !snapshot.days.length
      )
        throw new ProviderError(false);
      const { created, id } = snapshot.account;
      const ranges = historyRanges(created, snapshot.days[0]!.date);
      const fields = ranges
        .map(
          (
            range,
            i,
          ) => `period${i}: contributionsCollection(from:"${range[0]}T00:00:00Z",to:"${range.at(-1)}T23:59:59Z") {
        restrictedContributionsCount
        contributionCalendar { totalContributions weeks { contributionDays { date contributionCount } } }
      }`,
        )
        .join("\n");
      const result = await execute(inventoryQuery(fields), {
        login: username,
        author: id,
        until: now.toISOString(),
      });
      const user = z
        .object({ user: z.record(z.string(), z.unknown()) })
        .safeParse(result);
      if (!user.success) throw new ProviderError(true);
      let prior = ranges.flatMap((dates, i) => {
        const period = collectionSchema.safeParse(user.data.user["period" + i]);
        if (!period.success) throw new ProviderError(true);
        if (!verify && period.data.restrictedContributionsCount)
          throw new ProviderError(false);
        return validatedDays(period.data, dates);
      });
      if (verify) prior = await verify(prior);
      const repos = parseInventory(
        user.data.user.repositories,
        snapshot.repositories,
      );
      return {
        streak: streaks([...prior, ...snapshot.days], created),
        portfolio: portfolio(repos),
      };
    },
  };
}
