import { execFile } from "node:child_process";
import { classifyFailure } from "../reliability.js";
import { ProviderError, username, type Day } from "../activity.js";

// Use gh's own credential store. Only query text and variables pass through stdin.
export function cliGraphql(body: string, timeoutMs: number): Promise<Response> {
  return new Promise((resolve, reject) => {
    const child = execFile(
      "gh",
      [
        "api",
        "graphql",
        "--hostname",
        "github.com",
        "--include",
        "--input",
        "-",
      ],
      {
        windowsHide: true,
        timeout: timeoutMs,
        maxBuffer: 4 * 1024 * 1024,
        encoding: "utf8",
        env: {
          ...process.env,
          GH_PROMPT_DISABLED: "1",
          GH_DEBUG: "",
          GH_NO_UPDATE_NOTIFIER: "1",
        },
      },
      (error, stdout) => {
        try {
          const response = parseResponse(stdout);
          // gh can exit nonzero for a valid GraphQL error envelope.
          if (error && response.ok && !stdout.includes('"errors"'))
            throw new ProviderError(true);
          resolve(response);
        } catch {
          reject(new ProviderError(true, "transport"));
        }
      },
    );
    child.stdin?.on("error", () => reject(new ProviderError(true)));
    child.stdin?.end(body);
  });
}

export function parseResponse(stdout: string) {
  const match = /^HTTP\/[\d.]+ (\d{3})[^\n]*\n([\s\S]*?)\r?\n\r?\n/.exec(
    stdout,
  );
  if (!match) throw new ProviderError(true);
  const headers = new Headers();
  for (const line of match[2]!.split(/\r?\n/)) {
    const field =
      /^(x-oauth-scopes|x-ratelimit-remaining|x-ratelimit-reset|retry-after):\s*(.*)$/i.exec(
        line,
      );
    if (field) headers.append(field[1]!, field[2]!);
  }
  return new Response(stdout.slice(match[0].length), {
    status: Number(match[1]),
    headers,
  });
}

// Compare the CLI's calendar with the public, signed-out calendar. Never infer
// missing counts from color levels. A markup change must fail closed.
export function parsePublicCalendar(html: string) {
  const tips = new Map<string, number>();
  for (const match of html.matchAll(
    /<tool-tip\b[^>]*\bfor="(contribution-day-component-[\d-]+)"[^>]*>(No|[\d,]+) contributions? on /g,
  )) {
    const key = match[1]!;
    if (tips.has(key)) throw new ProviderError(true);
    tips.set(
      key,
      match[2] === "No" ? 0 : Number(match[2]!.replaceAll(",", "")),
    );
  }
  const result = new Map<string, number>();
  for (const match of html.matchAll(
    /<td\b[^>]*\bdata-date="(\d{4}-\d\d-\d\d)"[^>]*>/g,
  )) {
    const id = /\bid="(contribution-day-component-[\d-]+)"/.exec(match[0])?.[1];
    const n = id ? tips.get(id) : undefined;
    if (n === undefined || result.has(match[1]!)) throw new ProviderError(true);
    result.set(match[1]!, n);
  }
  return result;
}

export async function publicDays(days: Day[], request: typeof fetch = fetch) {
  const years = new Set(days.map((d) => d.date.slice(0, 4)));
  const calendars = new Map<string, Map<string, number>>();
  await Promise.all(
    Array.from(years, async (year) => {
      let html: string;
      try {
        const page = await request(
          `https://github.com/users/${username}/contributions?from=${year}-01-01&to=${year}-12-31`,
          {
            credentials: "omit",
            redirect: "error",
            signal: AbortSignal.timeout(5000),
            headers: { "Accept-Language": "en-US" },
          },
        );
        if (!page.ok) throw classifyFailure(page);
        html = await page.text();
      } catch (error) {
        if (error instanceof ProviderError) throw error;
        throw new ProviderError(true, "transport");
      }
      calendars.set(year, parsePublicCalendar(html));
    }),
  );
  // Signed-in and signed-out views can allocate activity to adjacent dates.
  // Always use the anonymous date assignments, with an independent range check.
  const result = days.map(({ date }) => {
    const contributionCount = calendars.get(date.slice(0, 4))?.get(date);
    if (contributionCount === undefined) throw new ProviderError(true);
    return { date, contributionCount };
  });
  const total = (rows: Day[]) =>
    rows.reduce((sum, d) => sum + d.contributionCount, 0);
  if (total(result) !== total(days)) throw new ProviderError(false);
  return result;
}
