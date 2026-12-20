# GitGlyph

**Turn public GitHub and LeetCode activity into SVG cards for a profile README.**

GitGlyph serves six GitHub cards, a combined GitHub dashboard and two LeetCode cards for [@rahulpoddar798](https://github.com/rahulpoddar798). [View the dashboard](https://gitglyph.vercel.app/) · [Check GitHub refresh status](https://github.com/rahulpoddar798/GitGlyph/actions/workflows/pages.yml) · [Offline example](examples/dashboard.svg)

[![Public GitHub activity dashboard](https://gitglyph.vercel.app/api/dashboard?username=rahulpoddar798)](https://gitglyph.vercel.app/)

## LeetCode activity

View the [solved problems card](https://gitglyph.vercel.app/api/leetcode?username=rahul_kumar000) and [practice and contests card](https://gitglyph.vercel.app/api/practice?username=rahul_kumar000). Both use the same public LeetCode handle.

Run `npm.cmd run leetcode` and open the [local tracker](http://127.0.0.1:3001/). It looks up [@rahul_kumar000](https://leetcode.com/u/rahul_kumar000/) on demand. No account sign-in, pasted numbers or tokens are needed. Stop it with Ctrl+C.

The first card request checks the public stats. Both images share that refresh. **The next visit after 15 minutes** checks again, following [Codolio's on-demand approach](https://codolio.com/help-center/article/profile-tracker). The tracker shows when you can check again. It runs no scheduled job. A problem solved moments ago can take longer to appear because of upstream caches.

| Local endpoint | What GitGlyph calculates |
| --- | --- |
| [GET /api/leetcode?username=rahul_kumar000](http://127.0.0.1:3001/api/leetcode?username=rahul_kumar000) | Total solved and each difficulty's share of the chart |
| [GET /api/practice?username=rahul_kumar000](http://127.0.0.1:3001/api/practice?username=rahul_kumar000) | Yearly submissions, active days and longest streak from daily counts, or the reviewed aggregates. Includes optional contest and badge data. |

GitGlyph sends the public handle to two independent third-party APIs. [LeetCode Stats API](https://leetcode-stats.tashif.codes/) supplies the difficulty totals, UTC submission calendar and day badges. [LeetPulse](https://github.com/vivekjutture/LeetPulse#-api-documentation) supplies contest participation and current rating. These services are unofficial. GitGlyph never signs in to LeetCode, scrapes profile pages, forwards cookies or calls Codolio. Only the public username is supported.

GitGlyph checks that the counts add up, fills inactive dates in the sparse calendar, and computes submissions, active days and the longest run across the rolling year. A missing calendar or optional field produces dashes or an unavailable practice card. A contest history score never substitutes for the current rating.

**LIVE** identifies a recent public API result. The timestamp accounts for the stats response's HTTP `Age` when available. **AS OF** identifies a saved snapshot or an older provider result. If the stats service fails temporarily, GitGlyph can show the most recent successful read from the past day as **STALE**. A cold failure returns an unavailable image. No demo data is used for recovery. Inspect `X-GitGlyph-Source`, `X-GitGlyph-State` and `X-GitGlyph-Refresh-At` on a successful live request. Cache and cooldown state are per process.

### LeetCode data sources

The regular API also serves these routes on its configured port (default 3000). Its `LEETCODE_MODE` defaults to `DATA_MODE` locally. Set it independently to run live LeetCode cards alongside an offline GitHub demo.

| Mode | Behavior |
| --- | --- |
| `live` | Refreshes the two cards together on demand. This is the default on the separate port 3001 tracker. |
| `demo` | Renders the dated offline reference with a DEMO label. |
| `file` | Reads `local-only/leetcode.json` on each request. The [manual editor](http://127.0.0.1:3001/manual) writes this optional file locally. Its previews stay separate from live results. |
| `github` | Reads an owner-maintained public JSON file at `rahulpoddar798/GitGlyph` → `main` → `data/leetcode.json`. The next request after five minutes checks for updates. GitHub may also cache the file. |

The production API uses `LEETCODE_MODE=live`. The hosted entry point also supports `LEETCODE_MODE=github` for a separately published JSON feed. To embed the two images, use this README markup.

```html
<a href="https://leetcode.com/u/rahul_kumar000/"><img src="https://gitglyph.vercel.app/api/leetcode?username=rahul_kumar000" width="392" alt="LeetCode problems solved by difficulty"></a>
<a href="https://leetcode.com/u/rahul_kumar000/"><img src="https://gitglyph.vercel.app/api/practice?username=rahul_kumar000" width="392" alt="LeetCode practice and contest results"></a>
```

GitHub's [image proxy](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/about-anonymized-urls) may delay updates. The tracker never uploads data or edits the README.

The feed uses the same fields as the editor's JSON file. See [the validator](src/leetcode.ts). Use an ISO UTC `observedAt` and integer `easy`, `medium` and `hard` counts. For `practice`, provide either the three reviewed aggregates or a complete array of daily submission counts in UTC order, including zeros, from the day after the prior year's anniversary through the observation date. Only the latter lets GitGlyph recompute streaks. An absent practice section without contest or badge data makes just the practice card unavailable.

Saved snapshots at least 24 hours old are marked **STALE**. Records seven days old or more are rejected. The [solved](examples/leetcode.svg) and [practice](examples/practice.svg) examples show **demo data from 19 December 2026**.

## Published GitHub cards

The profile embeds images from the [production API](https://gitglyph.vercel.app/api/stats?username=rahulpoddar798). Replace `stats` with `streak`, `languages`, `monthly`, `activity`, `repos` or `dashboard` to select a different image. These routes support only this account.

```markdown
![GitHub contribution calendar](https://gitglyph.vercel.app/api/stats?username=rahulpoddar798)
```

[GitHub Actions](.github/workflows/pages.yml) publishes a public data snapshot and static copies of the cards on pushes to main and on manual runs. Automatic runs are scheduled at minutes 07 and 37 of each hour in UTC. [Check scheduled runs](https://github.com/rahulpoddar798/GitGlyph/actions/workflows/pages.yml?query=event%3Aschedule) separately from pushes and manual refreshes. Card dates show when the data was fetched. Scheduling delays and image caches can delay visible updates.

The render job uses a short-lived read-only GitHub Actions token, checks contribution totals against the signed-out profile and parses every SVG before uploading a Pages artifact. A separate job deploys the artifact. If validation fails, Pages keeps the previous dated set.

If the API is unavailable, the [static dashboard](https://rahulpoddar798.github.io/GitGlyph/) and `https://rahulpoddar798.github.io/GitGlyph/api/<name>.svg` remain available on GitHub Pages. To switch the profile back, replace each API image URL in the profile README with the corresponding static URL.

To refresh manually, select **Run workflow** on [Publish GitGlyph cards](https://github.com/rahulpoddar798/GitGlyph/actions/workflows/pages.yml) using main. [GitHub can disable scheduled workflows after 60 days of repository inactivity](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule). Re-enable the workflow in Actions if needed.

## Request-time renderer

Vercel runs the Express app in `index.ts`. For direct updates, create a [fine-grained GitHub token](https://github.com/settings/personal-access-tokens/new) with public repositories read-only and no additional permissions. Save it as a production-only [Vercel Secret](https://vercel.com/docs/environment-variables/sensitive-environment-variables) named `GITGLYPH_PUBLIC_TOKEN` and redeploy. Keep the value out of source files, URLs and logs. Rotate it before it expires.

The first request after the one-minute cache expires queries GitHub's public data and checks contribution totals against the signed-out calendar. Concurrent requests on the same instance share the work. A push to another repository does not directly trigger a refresh. GitHub's contribution processing and [image proxy](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/about-anonymized-urls) can delay what visitors see.

Check the `X-GitGlyph-Source` response header on the [calendar](https://gitglyph.vercel.app/api/stats?username=rahulpoddar798) to verify the source. The [health endpoint](https://gitglyph.vercel.app/api/health) only reports process health.

| Source | Meaning |
| --- | --- |
| `github` | Direct GitHub data, marked LIVE with its observation time. |
| `snapshot` | A [validated public snapshot](https://rahulpoddar798.github.io/GitGlyph/api/snapshot.json) from Actions, marked AS OF or STALE. Used when the token is absent or direct loading fails. |
| `last-good` | A previous direct result marked STALE when no newer fallback is available. |

After a failure, the next request can retry direct access after 30 seconds or a longer GitHub rate-limit delay. In snapshot-only mode the cache lasts up to five minutes, dropping to two minutes once a publication is overdue. Snapshots are marked STALE after 90 minutes. The API rejects data older than 24 hours and never substitutes demo numbers. GitHub Pages retains the last successful dated files independently.

## Run locally

Use Node.js 22.13 or newer and npm. Run these commands in PowerShell from the workspace root.

~~~powershell
npm.cmd ci
npm.cmd run dev
~~~

Open the [dashboard](http://127.0.0.1:3000/api/dashboard?username=rahulpoddar798) or [health endpoint](http://127.0.0.1:3000/api/health). Stop the server with Ctrl+C. To run compiled JavaScript, use `npm.cmd run build` followed by `npm.cmd start`. The server binds to loopback only.

The default mode is `demo`. After dependency installation, it works offline without a token. To regenerate the demo without starting a server, run the following.

~~~powershell
npm.cmd run example
Start-Process .\examples\dashboard.svg
~~~

## GitHub cards and reporting periods

Each image accepts the same query, `?username=rahulpoddar798`.

| Endpoint | What it shows |
| --- | --- |
| [stats](http://127.0.0.1:3000/api/stats?username=rahulpoddar798) | Rolling 12-month contribution calendar and commits, total public PRs and owned public repositories |
| [monthly](http://127.0.0.1:3000/api/monthly?username=rahulpoddar798) | Calendar year through the date on the card |
| [streak](http://127.0.0.1:3000/api/streak?username=rahulpoddar798) | Lifetime contributions and consecutive active UTC dates since account creation. The current streak ends today and is zero if today is inactive. |
| [languages](http://127.0.0.1:3000/api/languages?username=rahulpoddar798) | Language bytes summed across owned public non-forks. Zero-byte entries are excluded. More than six languages are grouped as the top five plus Other. |
| [activity](http://127.0.0.1:3000/api/activity?username=rahulpoddar798) | Latest authored default-branch commit per owned public repository, including forks, sorted by commit date and limited to four repositories |
| [repos](http://127.0.0.1:3000/api/repos?username=rahulpoddar798) | Original and forked public repositories, plus stars and forks received by originals |

In demo mode the lifetime total, language percentages and recent activity descriptions are dated reference values. Daily records cover only the rolling year. The extra repository counts use a public inventory captured on 19 December 2026. Demo mode makes no network calls.

## Live mode

Copy `.env.example` to `.env` if the latter does not already exist. Set `DATA_MODE=live` and choose one of the following methods, then restart the server.

- **Local GitHub CLI** — Set `GITHUB_AUTH=cli` and leave `GITHUB_TOKEN` empty. The server runs fixed read-only GraphQL queries via an existing authenticated `gh` installation. The credential stays with the CLI. GitGlyph checks the [OAuth scope header](https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/scopes-for-oauth-apps) and rejects missing headers or scopes outside `gist`, `read:org` and `repo`. In particular, it rejects `read:user` and `user` because of [GitHub's contribution visibility rules](https://docs.github.com/en/graphql/reference/users#contributionscollection).
- **Dedicated token** — Set `GITHUB_AUTH=token` and supply an unscoped classic token in the server environment or the ignored local file. This mode requires an explicitly empty scope header and verifies the daily counts against the signed-out calendar. Never put a credential in a URL, client, log or tracked file.

Both live configurations use the dates and daily counts visible on the signed-out GitHub contribution calendar, including any anonymized counts the user has chosen to display publicly. The provider checks the rolling and historical totals against GraphQL. The two views can assign activity to adjacent dates. GitGlyph never requests private repository names or private commit text. The signed-out HTML may change. Missing data triggers the stale or unavailable response, and mismatched totals are rejected.

Run `npm.cmd run check:live` for a separate network check. It uses the selected authentication method regardless of the server mode, validates the daily sums against GitHub, parses each SVG and prints the date range and public totals. The demo numbers are only regression expectations.

## Request flow

1. `GET /api/health` reports the process status and configured mode without contacting GitHub. `GET /api/stats?username=rahulpoddar798` checks the query before accessing the provider. Invalid queries return 400 and other accounts return 404.
2. The calendar and monthly chart share one base snapshot. Other cards request one additional snapshot tied to the same timestamp. It fetches earlier activity in disjoint periods, together with the repository inventory. Each local cache holds one result per process for 15 minutes or until the UTC date changes. Simultaneous requests share one refresh. A restart clears the cache.
3. The configured provider supplies daily records. GitHub requests have a five-second timeout, extended to ten seconds for GraphQL on Actions. GraphQL errors, incomplete dates and inconsistent totals fail validation.
4. Statistics are calculated separately from the SVG drawing code. The reporting period starts the day after the previous year's anniversary and includes today. A leap-day anniversary uses 28 February in a shorter year. Week padding has no statistical weight. Ties use the earliest peak. Commits cover the same period, pull requests count all authored public PRs and public repositories include owned forks.
5. The HTTP response contains self-contained SVG. A transient failure can reuse a live snapshot younger than 24 hours with a **STALE** timestamp. Otherwise the service sends an unavailable card with 503 for temporary failures or 502 for rejected upstream access. Stale and error responses use `no-store`. Live mode never switches to demo data.

The repository query covers up to 100 public repositories and 100 languages per repository. It verifies repository and byte totals before displaying results. Incomplete inventory data causes the detailed cards to fall back or report unavailability. The base calendar and monthly chart remain independent.

## Operating the local API

The default limit is 120 requests per socket IP per fixed 60-second window across all image routes. Change `REQUESTS_PER_MINUTE` to tune it. The server ignores forwarding headers. Health and [metrics](http://127.0.0.1:3000/api/metrics) remain accessible during throttling. Requests over 512 URL characters return 414. Client throttling returns 429 and a `Retry-After` delay in seconds.

Each successful snapshot reuses its rendered SVGs. Responses expire with their source snapshot or at UTC midnight. A transport or server failure within 2.5 seconds can trigger one shared retry after a random 100–300 ms delay. Invalid data and authorization errors never trigger that retry. Upstream throttling pauses both caches' refreshes until the later of the [GitHub reset and retry hints](https://docs.github.com/en/graphql/overview/rate-limits-and-query-limits-for-the-graphql-api), defaulting to 60 seconds if no valid delay is available.

The server writes one JSON record per completed request. Use `X-Request-ID` to match a response with its log. Only the server-generated ID, fixed route, timestamp, status, state and elapsed milliseconds are logged. The local metrics endpoint returns cumulative counts since startup.

| Counter | Meaning |
| --- | --- |
| requests, rejected, errors, stale | Completed requests, local 429s, 5xx responses and stale cards |
| hit, joined | Fresh snapshot hits and callers sharing a pending refresh |
| refresh, failure, retry | Provider attempts, failed attempts and scheduled retries |
| limited, cooldown | Upstream throttle responses and attempts blocked during a pause |

For repeated stale or unavailable cards, check the counters, then run `npm.cmd run check:live` once any cooldown ends. Check the configured authentication method and public calendar availability. The health endpoint reports process health only. Ctrl+C or SIGTERM stops accepting new connections and allows up to 25 seconds for active requests.

## Verification

~~~powershell
npm.cmd run verify
npm.cmd audit --omit=dev --audit-level=high
~~~

`verify` runs formatting checks, type checking, Vitest, the build, example generation and `npm.cmd run test:load`. The load test starts an isolated demo server on a random loopback port, requests each of the nine SVG routes 100 times at concurrency 24 and checks that the next request is throttled. Timings describe local demo responses only.

The [CI workflow](.github/workflows/ci.yml) installs from the lockfile, runs verification, checks generated examples and audits production dependencies. It has read-only repository permissions and no deployment step. It does not use live credentials.

### Running the API outside GitHub Pages

The standalone API binds to loopback. Keep one process for a single account. Before scaling beyond one instance, share snapshot storage, refresh coordination, quota cooldowns and client limits to avoid multiplying upstream requests. For public hosting, test a dedicated unscoped token on the target runtime, restrict metrics at the network boundary and configure client IP handling for the actual proxy. Verify public HTTPS, GitHub image caching, layout and fallback behavior before changing any profile links.

Vitest uses local HTTP requests and simulated GitHub responses. It compares the demo's grid and labels with the reference SVG, including 148 contributions over 22 active days, 50 in May and a peak of 40 on 23 September. The [icon credits](licenses/CREDITS.txt) and [license](licenses/DEVICON-LICENSE.txt) accompany the extracted GitHub mark.
