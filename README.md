<h1 align="center">GitGlyph</h1>

<p align="center">
  Add GitHub contributions and LeetCode progress to your profile README with a few lines of Markdown.
</p>

<p align="center">
  <strong><a href="https://gitglyph.vercel.app/builder">Build your cards →</a></strong>
  &nbsp; · &nbsp; <a href="#quick-start">Quick start</a>
  &nbsp; · &nbsp; <a href="#choose-a-card">Card gallery</a>
  &nbsp; · &nbsp; <a href="docs/running.md">Self-host</a>
</p>

<p align="center">
  <img src="examples/readme/stats.svg" width="98%" alt="Demo GitHub calendar with daily contributions, active days and streaks">
  <br>
  <img src="examples/readme/leetcode.svg" width="48%" alt="Demo LeetCode card showing 256 problems solved by difficulty">
  <img src="examples/readme/practice.svg" width="48%" alt="Demo LeetCode card showing practice days, streaks, contest rating and badges">
</p>

<p align="center"><em>All previews use fictional usernames and sample data. Your cards use your public stats.</em></p>

## Quick start

The hosted service needs only a public username. You can use either platform or both. No sign-in, access token, fork or scheduled workflow is required.

1. **[Open the card builder](https://gitglyph.vercel.app/builder)** and enter your usernames without the `@` prefix.
2. **Choose your cards.** Select **Preview cards**, check your stats, then select **Copy Markdown**.
3. **Paste the Markdown** into your repository’s `README.md`, outside any code block. Preview your changes and commit.

For a GitHub profile, use the public repository that matches your username. For example, the fictional user `demo-dev` would edit `demo-dev/demo-dev/README.md`. [Learn how to create a profile README](https://docs.github.com/en/account-and-profile/how-tos/profile-customization/managing-your-profile-readme).

## Copy a layout

### GitHub and LeetCode together

Paste this HTML into your README to match the preview above. Replace `YOUR-GITHUB-USERNAME` once and `YOUR_LEETCODE_USERNAME` twice. The two handles can be different.

```html
<p align="center">
  <img width="98%" src="https://gitglyph.vercel.app/api/stats?username=YOUR-GITHUB-USERNAME" alt="GitHub contribution calendar">
  <br>
  <img width="48%" src="https://gitglyph.vercel.app/api/leetcode?username=YOUR_LEETCODE_USERNAME" alt="LeetCode problems solved by difficulty">
  <img width="48%" src="https://gitglyph.vercel.app/api/practice?username=YOUR_LEETCODE_USERNAME" alt="LeetCode practice and contests">
</p>
```

### GitHub dashboard

Use this single image for all six GitHub panels. [Preview the full dashboard](examples/readme/dashboard.svg).

```markdown
![GitHub activity dashboard](https://gitglyph.vercel.app/api/dashboard?username=YOUR-GITHUB-USERNAME)
```

### LeetCode cards

Keep either image or both.

```markdown
![LeetCode problems solved](https://gitglyph.vercel.app/api/leetcode?username=YOUR_LEETCODE_USERNAME)

![LeetCode practice and contests](https://gitglyph.vercel.app/api/practice?username=YOUR_LEETCODE_USERNAME)
```

## Choose a card

Click a card name to preview it. To switch cards, replace the path in the image URL and keep `?username=` followed by the handle for that platform.

| GitHub preview | Path | What you’ll see |
| --- | --- | --- |
| [Calendar](examples/readme/stats.svg) | `/api/stats` | Daily contributions, active days, best day and streaks over 12 months |
| [Streaks](examples/readme/streak.svg) | `/api/streak` | Current and longest runs of active days over 12 months |
| [Monthly chart](examples/readme/monthly.svg) | `/api/monthly` | Contributions by month since January |
| [Languages](examples/readme/languages.svg) | `/api/languages` | Share of original repositories by primary language |
| [Recent activity](examples/readme/activity.svg) | `/api/activity` | The four repositories with the most recent pushes |
| [Repositories](examples/readme/repos.svg) | `/api/repos` | Owned repositories split by type, plus stars and forks received by originals |
| [Dashboard](examples/readme/dashboard.svg) | `/api/dashboard` | All six panels in one SVG |

Repository cards cover up to **100 public repositories you own**, ordered by the latest push from any contributor. Each original repository with a primary language gets one vote in the language chart. Streaks use UTC dates and reset to zero if today has no contributions.

| LeetCode preview | Path | What you’ll see |
| --- | --- | --- |
| [Problems solved](examples/readme/leetcode.svg) | `/api/leetcode` | Total distinct problems solved and the Easy, Medium and Hard breakdown |
| [Practice and contests](examples/readme/practice.svg) | `/api/practice` | Submissions, active days and longest streak over 12 months, plus available contest stats and current-year badges |

Repeated attempts count toward submissions. Solving the same problem twice counts once toward problems solved. A dash means the provider omitted that value.

## How updates work

Once you commit the image links, you can leave your README alone. GitGlyph checks for updates **on demand**. It reuses a result for up to 15 minutes, then checks again on the next request. Upstream services and [GitHub’s image proxy](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/about-anonymized-urls) can delay what you see.

| Label | Meaning |
| --- | --- |
| **LIVE** | A recent public result, with a UTC timestamp |
| **AS OF** | A saved snapshot or an older response from the provider |
| **STALE** | A previous result for the same account, reused for up to a day after a temporary failure |
| **DEMO** | An offline example. Live requests never fall back to demo data. |

## Troubleshooting

| Symptom | What to check |
| --- | --- |
| Markdown appears as text | Remove the surrounding triple backticks and any four-space indentation. |
| Image is missing | Open the image URL directly. Check the platform, replace the placeholder and include exactly one `username` parameter. |
| Numbers look old | Compare the timestamp on the direct image with the one on GitHub. If the direct image is newer, allow time for GitHub’s cache to refresh. |
| Repository cards are unavailable | Try the calendar, streaks or monthly chart. These work independently of the [GitHub REST quota](https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api). |
| Solved count works but practice is missing | The provider may have returned only solved totals. Try again later. |

Check [service health](https://gitglyph.vercel.app/api/health) or [report a problem](CONTRIBUTING.md) with the card name and the error you saw.

## Data and privacy

Your username is visible in the image URL. GitGlyph reads GitHub’s public contribution calendar and [public repository data](https://docs.github.com/en/rest/repos/repos#list-repositories-for-a-user). For LeetCode, it sends your handle to [LeetCode Stats API](https://leetcode-stats.tashif.codes/) for solved counts, submissions and badges, and [LeetPulse](https://github.com/vivekjutture/LeetPulse) for contests. Both are unofficial services.

GitGlyph never signs in to your account or edits your profile. **Keep passwords, cookies and tokens out of image URLs, READMEs and issues.**

## Run locally

With Node.js 22.13 or later and npm installed, run these commands from the repository root.

```sh
npm ci
npm run dev
```

The default server runs an offline demo. For public lookups, set `DATA_MODE=public` in `.env`, restart the server and open the [local builder](http://127.0.0.1:3000/builder).

[Setup and self-hosting](docs/running.md) · [Contributing](CONTRIBUTING.md) · [Third-party credits](licenses/CREDITS.txt) · [Devicon license](licenses/DEVICON-LICENSE.txt)

## License

GitGlyph uses the [Apache License 2.0](LICENSE). [Section 3](LICENSE#L74-L89) covers the contributor patent grant and its conditions.
