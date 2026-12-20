# GitGlyph

Show your **GitHub contributions and LeetCode progress** in your GitHub README. Enter your public usernames once and GitGlyph generates SVG images that refresh when people view them. No sign-in, token, fork or GitHub Action required.

**[Build your cards →](https://gitglyph.vercel.app/builder)** · [All nine cards](#choose-a-card) · [Self-host](docs/running.md) · [Contribute](CONTRIBUTING.md) · [Apache 2.0](LICENSE)

[![Example GitHub contribution calendar for torvalds](https://gitglyph.vercel.app/api/stats?username=torvalds)](https://gitglyph.vercel.app/builder?github=torvalds)

<a href="https://gitglyph.vercel.app/builder?leetcode=rahul_kumar000"><img src="https://gitglyph.vercel.app/api/leetcode?username=rahul_kumar000" width="48%" alt="LeetCode solved problems for rahul_kumar000"></a>
<a href="https://gitglyph.vercel.app/builder?leetcode=rahul_kumar000"><img src="https://gitglyph.vercel.app/api/practice?username=rahul_kumar000" width="48%" alt="LeetCode practice and contests for rahul_kumar000"></a>

*The GitHub and LeetCode examples above use different public accounts. Click a card to edit its example.*

## Add cards to your profile

1. Open the [card builder](https://gitglyph.vercel.app/builder). Enter your GitHub username, your LeetCode username or both. Use the handles without `@` or a profile URL.
2. Choose the cards, select **Preview cards** and check that your stats appear. Choose **Copy Markdown**.
3. On GitHub, open the public repository named exactly like your GitHub username. For example, `octocat` would open `octocat/octocat`. [Create a profile README](https://docs.github.com/en/account-and-profile/how-tos/profile-customization/managing-your-profile-readme) if you need one.
4. Paste the Markdown into the root `README.md`, outside any code block. Preview and commit the change. The same images work in a project README.

### Copy and edit by hand

Replace `YOUR-GITHUB-USERNAME` and `YOUR_LEETCODE_USERNAME` separately. Keep only the lines you want. The dashboard includes all six GitHub panels.

```markdown
![My GitHub dashboard](https://gitglyph.vercel.app/api/dashboard?username=YOUR-GITHUB-USERNAME)

![My LeetCode progress](https://gitglyph.vercel.app/api/leetcode?username=YOUR_LEETCODE_USERNAME)

![My LeetCode practice and contests](https://gitglyph.vercel.app/api/practice?username=YOUR_LEETCODE_USERNAME)
```

<details>
<summary>Place the two LeetCode cards side by side</summary>

```html
<p align="center">
  <img width="48%" alt="Solved by difficulty" src="https://gitglyph.vercel.app/api/leetcode?username=YOUR_LEETCODE_USERNAME">
  <img width="48%" alt="Practice and contests" src="https://gitglyph.vercel.app/api/practice?username=YOUR_LEETCODE_USERNAME">
</p>
```

</details>

## Choose a card

Each link opens a working example. Change the last part of the path to select a card. Each image accepts exactly one query parameter, `username`.

| GitHub card | What it measures |
| --- | --- |
| [`/api/stats`](https://gitglyph.vercel.app/api/stats?username=torvalds) | Daily contributions, active days, peak count and streaks over the last 12 months |
| [`/api/monthly`](https://gitglyph.vercel.app/api/monthly?username=torvalds) | Contributions by month in the current calendar year |
| [`/api/streak`](https://gitglyph.vercel.app/api/streak?username=torvalds) | Total contributions, current streak through today UTC and longest streak in the last 12 months |
| [`/api/repos`](https://gitglyph.vercel.app/api/repos?username=torvalds) | Owned public repositories, originals, forks and stars and forks received by originals |
| [`/api/languages`](https://gitglyph.vercel.app/api/languages?username=torvalds) | Share of original repositories by primary language, excluding those without one |
| [`/api/activity`](https://gitglyph.vercel.app/api/activity?username=torvalds) | Four most recently pushed repositories, including forks. A push may come from any contributor. |
| [`/api/dashboard`](https://gitglyph.vercel.app/api/dashboard?username=torvalds) | All six GitHub panels in one SVG |

GitGlyph uses the signed-out GitHub calendar and up to **100 owned public repositories**, ordered by latest push, from [GitHub’s REST API](https://docs.github.com/en/rest/repos/repos#list-repositories-for-a-user). A language gets one vote per repository. A day without contributions ends the current streak. The maintainer’s existing GitHub cards keep their [separate published data and historical metrics](docs/running.md#maintainer-publication).

| LeetCode card | What it measures |
| --- | --- |
| [`/api/leetcode`](https://gitglyph.vercel.app/api/leetcode?username=rahul_kumar000) | Total solved and difficulty split across Easy, Medium and Hard |
| [`/api/practice`](https://gitglyph.vercel.app/api/practice?username=rahul_kumar000) | Submissions, active days and longest streak over 12 months, plus available contest rating, participation and current-year day badges |

Submissions include repeated attempts. The solved count tracks distinct problems. A dash means the source omitted a value. The practice card can be unavailable even when the solved card works.

## When will my stats change?

GitGlyph checks for updates **on demand**. A visit can reuse a result for 15 minutes. The next request after expiry fetches fresh data. Separate server instances can refresh at different times. Upstream providers and [GitHub’s image proxy](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/about-anonymized-urls) can add delays. You can leave your README unchanged after solving a problem.

| Card label | Meaning |
| --- | --- |
| **LIVE** | A recent public result. The time is in UTC. |
| **AS OF** | A dated snapshot or an older provider response. |
| **STALE** | An older successful result for this same handle. Live lookups can reuse it for up to a day after a temporary failure. |
| **DEMO** | A dated offline example. Failed live lookups never use demo values. |

## Troubleshooting

- **Old numbers** — Open the image URL directly and check the timestamp. If the direct card is newer, allow time for GitHub’s cache to update.
- **Broken image** — Check the handle on the correct platform and try the URL directly. GitHub handles accept letters, digits and single internal hyphens. LeetCode handles also accept underscores. Both have a 39-character limit here. Extra or repeated parameters return `400`. A missing account may return `404`.
- **Unavailable or rate limited** — Retry later. Follow `Retry-After` when present. The shared service uses [GitHub’s unauthenticated REST quota](https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api). If repository cards are temporarily unavailable, try `stats`, `monthly` or `streak`, which use only the public calendar.
- **Still stuck?** Check the [service health](https://gitglyph.vercel.app/api/health) and [report an issue](https://github.com/rahulpoddar798/GitGlyph/issues). Include the card name and observed error. Remove sensitive details.

## Data and privacy

Image URLs and public README content reveal the usernames you choose. GitHub lookups use publicly visible data, including any anonymized counts a user shares publicly. LeetCode requests send the handle to [LeetCode Stats API](https://leetcode-stats.tashif.codes/) for solved counts, submissions and badges, and [LeetPulse](https://github.com/vivekjutture/LeetPulse) for contests. Both are independent, unofficial services and can cache results or become unavailable. GitGlyph does not sign in to your account or modify your profile.

**Never put a password, cookie or access token in a card URL, README or issue.**

## Run or contribute

GitGlyph uses Node.js 22.13+, TypeScript, Express and SVG. Run `npm ci`, then `npm run dev` for the offline demo. Set `DATA_MODE=public` for keyless public lookups. See the [setup and operations guide](docs/running.md) and [contributing guide](CONTRIBUTING.md).

## License

GitGlyph is licensed under the [Apache License, Version 2.0](LICENSE). [Section 3](LICENSE#L74-L89) contains the explicit contributor patent grant and its conditions. See the [third-party credits](licenses/CREDITS.txt) and [Devicon license](licenses/DEVICON-LICENSE.txt) for bundled marks and example data.
