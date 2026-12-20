# Running GitGlyph

If you only want cards on your GitHub profile, [use the hosted builder](https://gitglyph.vercel.app/builder). The following instructions are for developers and self-hosters.

## Run locally

Use Node.js 22.13 or newer and npm. On Windows PowerShell, use `npm.cmd` if script execution is restricted.

```sh
git clone https://github.com/rahulpoddar798/GitGlyph.git
cd GitGlyph
npm ci
npm run dev
```

Open the [local demo dashboard](http://127.0.0.1:3000/api/dashboard?username=rahulpoddar798) or [health check](http://127.0.0.1:3000/api/health). Stop with Ctrl+C. The default offline demo uses the public reference from 19 December 2026. Its handles are `rahulpoddar798` and `rahul_kumar000`. Run `npm run example` to regenerate [the demo SVGs](../examples).

To serve other accounts, create a local `.env` in the repository root or edit the existing one. Restart the server after changes.

```dotenv
DATA_MODE=public
LEETCODE_MODE=live
PORT=3000
REQUESTS_PER_MINUTE=120
```

Open the [local builder](http://127.0.0.1:3000/builder) or [try a public calendar](http://127.0.0.1:3000/api/stats?username=octocat). The preview uses the local server. Generated Markdown defaults to the shared HTTPS service because GitHub cannot reach your loopback address.

| Variable | Local behavior |
| --- | --- |
| `DATA_MODE` | `demo` serves the offline example. `public` serves public GitHub accounts without credentials. `live` adds the maintainer GraphQL path described below. |
| `LEETCODE_MODE` | Defaults to `demo` for offline mode and `live` otherwise. Can be set independently. |
| `PORT` | Defaults to 3000. The Node server listens on 127.0.0.1. |
| `REQUESTS_PER_MINUTE` | Defaults to 120 requests per IP in a fixed 60-second window per process. |
| `GITGLYPH_ORIGIN` | Set this to your public HTTPS origin for self-hosted builder links, e.g. `https://cards.example.org`. Omit paths, credentials, queries and fragments. |

### Self-host

For the standalone service, run `npm run build` and `npm start` with the public settings above. Put an HTTPS reverse proxy in front of the loopback server. Restrict `/api/metrics` to trusted local access at the proxy. The standalone server counts requests by socket IP and ignores forwarded addresses, so a proxy can share one bucket. Enforce client limits at your proxy and size the upstream limit accordingly.

For a Vercel fork, import the repository root as an Express project. Set `LEETCODE_MODE=live` and `GITGLYPH_ORIGIN` to your public HTTPS origin and redeploy. [The hosted entry point](../index.ts) enables keyless GitHub lookups automatically, omits metrics and uses the platform-supplied client IP. Leave all GitHub token settings empty for ordinary use. The root URL keeps the existing maintainer dashboard redirect. Link users to `/builder`.

Verify the generated Markdown points to your domain. Open both an image and the [health route](https://gitglyph.vercel.app/api/health) on your own origin before embedding. The included Pages publisher skips forks. It only publishes the original maintainer’s snapshot and is unnecessary for public account lookups.

## How one request works

```text
GET /api/stats?username=octocat
   → validate query and normalize GitHub login
   → find this account’s cache or fetch its signed-out calendar
   → validate every expected UTC date and calculate totals
   → render an escaped, self-contained SVG
```

[GitHub fetching](../src/providers/public-github.ts), [statistics](../src/activity.ts), [streaks and repository summaries](../src/dashboard.ts) and [drawing](../src/renderers) are separate. A rolling year starts the day after last year’s anniversary and includes today UTC. The anniversary of 29 February falls on 28 February in a shorter year. Padding cells have no statistical weight. Peak ties use the earliest date. Missing calendar dates fail validation.

The public calendar, monthly and streak cards share one base result. A request for repository details uses one additional [REST request](https://docs.github.com/en/rest/repos/repos#list-repositories-for-a-user) for the 100 most recently pushed owned public repositories. The activity card reports repository pushes, including forks. Language shares count one primary language per original, skipping unclassified repositories. More than six languages are grouped into the top five and Other. Public GitHub HTML can change, and the [anonymous REST quota](https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api) is shared by outgoing IP. A REST quota pause leaves the public calendar available.

### LeetCode

Live lookups send only the requested handle to the [two public services described in the README](../README.md#data-and-privacy). Both cards share a refresh. GitGlyph checks that solved totals match the three difficulties and that returned profile and badge identities match the requested user. A validated sparse UTC calendar counts omitted dates as inactive. Invalid calendars, absent contest ratings or unavailable badges produce dashes. A missing practice section with no usable contest or badge data makes just that card unavailable.

For a focused local preview, run `npm run leetcode` and open [the tracker](http://127.0.0.1:3001/?username=lee215). Replace the username to test another handle. The tracker shows the next eligible refresh. It is separate from the production API.

| LeetCode mode | Source |
| --- | --- |
| `live` | Public lookups for any supported handle. The next visit after 15 minutes checks again. |
| `demo` | Offline example, marked DEMO. |
| `file` | The [manual editor](http://127.0.0.1:3001/manual) writes `local-only/leetcode.json` on loopback. The API reads the file per request. |
| `github` | Optional maintainer feed at `rahulpoddar798/GitGlyph` on `main`, path `data/leetcode.json`, checked after five minutes on demand. Requires a separately published file. |

Demo and saved feeds are bound to the original example handle. The [feed validator](../src/leetcode.ts) expects a username, ISO UTC `observedAt`, integer `easy`, `medium` and `hard` counts and optional `practice`, `contest` and `badges`. Practice accepts reviewed aggregates or one submission count per day, oldest first, including zeros. GitGlyph recomputes streaks from daily counts. Saved observations become STALE at 24 hours and expire at seven days. The hosted entry point supports only `live` and `github` LeetCode modes.

## Operations

A warm process keeps up to 128 recently used public account services per platform, separate from the maintainer GitHub service. Each holds its own pending refresh and last successful result. Concurrent requests for one handle share the work. Restarts and cache eviction discard those results. Public GitHub cards refresh on demand after 15 minutes or at UTC midnight. LeetCode uses 15 minutes and accounts for the upstream HTTP `Age` header when available. Multiple instances have independent caches, cooldowns and request limits. For higher traffic, coordinate these across instances.

Temporary failures may return a previous successful result from the same account, marked STALE, for up to 24 hours. Fast transport failures can trigger one shared retry after a short delay. Quota failures respect server cooldowns. Stale and error responses use `no-store`. Live requests never fall back to example values.

| Response | Meaning |
| --- | --- |
| `200` | SVG card. Inspect `X-GitGlyph-State`, hosted `X-GitGlyph-Source` and, for fresh LeetCode lookups, `X-GitGlyph-Refresh-At`. |
| `400` / `414` | Invalid query or URL over 512 characters. |
| `404` | Unknown endpoint, unsupported mode or upstream account reported missing. |
| `429` | Local request limit reached. Wait for `Retry-After` seconds. |
| `502` / `503` | Upstream access rejected or data temporarily unavailable. Inspect `Retry-After` when supplied. |

`GET /api/health` checks process health without contacting any provider. Local `GET /api/metrics` shows requests, errors, stale responses, rejected requests, cache hits, joins, refresh attempts, failures, retries, upstream limits and cooldowns. These routes remain available during throttling. Shut down with Ctrl+C or SIGTERM. The local server allows up to 25 seconds for pending work.

## Maintainer publication

The existing hosted `rahulpoddar798` GitHub cards retain a separate source. The [Pages workflow](../.github/workflows/pages.yml) uses read-only GitHub Actions access in the render job, cross-checks public counts, validates the SVGs and uploads an artifact for a separate deploy job. It runs on pushes to main, manual dispatch and a schedule at minutes 07 and 37 UTC. [View runs](https://github.com/rahulpoddar798/GitGlyph/actions/workflows/pages.yml). [GitHub may disable inactive schedules](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule).

The [static dashboard](https://rahulpoddar798.github.io/GitGlyph/) and [validated snapshot](https://rahulpoddar798.github.io/GitGlyph/api/snapshot.json) retain the last successful publication. Snapshot checks take at most five minutes between visits on a warm instance, dropping to two minutes once overdue. The API labels snapshots AS OF, then STALE at 90 minutes and rejects them at 24 hours. Static files retain their original dates.

The GraphQL path adds annual commits, public PR totals, lifetime streaks, language bytes and the latest authored default-branch commit per owned public repository. It requires complete totals across at most 100 repositories and 100 languages per repository. A failed inventory does not block the base calendar.

For local maintainer checks, use `DATA_MODE=live` with `GITHUB_AUTH=cli` and an already authenticated GitHub CLI, or `GITHUB_AUTH=token` with an unscoped classic token in the server environment. Run `npm run check:live` to verify this path separately. GitGlyph checks [OAuth scopes](https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/scopes-for-oauth-apps) and compares counts to the signed-out calendar. The CLI path rejects scopes outside `gist`, `read:org` and `repo`. The classic token path requires an empty scope header.

The hosted maintainer path optionally accepts a production-only, fine-grained, public read-only `GITGLYPH_PUBLIC_TOKEN` in server-side secrets. It checks direct data on demand after one minute and uses the published snapshot as backup. Failed direct queries pause for at least 30 seconds. No other account uses this credential or snapshot. Never put credentials in source, SVGs, logs, URLs or README files.
