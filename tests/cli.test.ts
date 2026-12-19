import { it, expect, vi } from "vitest";
import {
  parseResponse,
  publicDays,
  parsePublicCalendar,
} from "../src/providers/cli.js";
import { createGithub } from "../src/providers/github.js";
import { username, ProviderError } from "../src/activity.js";

const html = `<td data-date="2026-01-01" id="contribution-day-component-4-0"></td>
<td data-date="2026-01-02" id="contribution-day-component-5-0"></td>
<tool-tip for="contribution-day-component-5-0">1 contribution on January 2nd.</tool-tip>
<tool-tip for="contribution-day-component-4-0">No contributions on January 1st.</tool-tip>`;
const days = [
  { date: "2026-01-01", contributionCount: 1 },
  { date: "2026-01-02", contributionCount: 0 },
];

it("uses signed-out dates and sends no authentication to the public calendar", async () => {
  const request = vi.fn<typeof fetch>(async () => new Response(html));
  const shown = await publicDays(days, request);
  expect(shown.map((row) => row.contributionCount)).toEqual([0, 1]);
  expect(request).toHaveBeenCalledTimes(1);
  const [url, options] = request.mock.calls[0]!;
  expect(String(url)).toMatch(
    /^https:\/\/github.com\/users\/rahulpoddar798\/contributions/,
  );
  expect(options?.credentials).toBe("omit");
  expect(new Headers(options?.headers).has("authorization")).toBe(false);
});
it("rejects a missing day, repeated tooltip and totals that differ from public counts", async () => {
  await expect(publicDays(days, async () => new Response(""))).rejects.toThrow(
    ProviderError,
  );
  expect(() => parsePublicCalendar(html + html)).toThrow(ProviderError);
  await expect(
    publicDays(
      days,
      async () =>
        new Response(html.replace("1 contribution", "2 contributions")),
    ),
  ).rejects.toMatchObject({ transient: false });
});
it("parses gh headers without forwarding other fields", async () => {
  const response = parseResponse(
    "HTTP/2.0 200 OK\r\nX-Oauth-Scopes: gist, read:org, repo\r\nX-Extra: ignored\r\n\r\n{}",
  );
  expect(response.headers.get("x-oauth-scopes")).toBe("gist, read:org, repo");
  expect(response.headers.has("x-extra")).toBe(false);
  expect(await response.json()).toEqual({});
  expect(() => parseResponse("no header")).toThrow(ProviderError);
});
it.each(["user", "read:user, repo", "repo, unknown"])(
  "rejects unsupported CLI scope %s",
  async (scope) => {
    const provider = createGithub(
      async () => Response.json({}, { headers: { "x-oauth-scopes": scope } }),
      publicDays,
      "cli",
    );
    await expect(provider.load(username, new Date())).rejects.toMatchObject({
      transient: false,
    });
  },
);
