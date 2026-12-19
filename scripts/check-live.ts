import { liveProvider } from "../src/providers/github.js";
import { createService } from "../src/service.js";
import { cards } from "../src/renderers/dashboard.js";
import { DOMParser } from "@xmldom/xmldom";
import { ProviderError } from "../src/activity.js";

const token = process.env.GITHUB_TOKEN?.trim();
if (!token && process.env.GITHUB_AUTH !== "cli") {
  console.error("Live verification pending. GITHUB_TOKEN is missing.");
  process.exitCode = 1;
} else {
  try {
    const getCard = createService(liveProvider());
    const card = await getCard(true);
    const { stats, details } = card;
    const parser = new DOMParser({
      onError: () => {
        throw Error("Invalid SVG");
      },
    });
    for (const render of Object.values(cards)) {
      const svg = render(card);
      if (
        !svg.includes("LIVE ·") ||
        (token && svg.includes(token)) ||
        parser.parseFromString(svg, "image/svg+xml").documentElement
          ?.localName !== "svg"
      )
        throw Error("Invalid response");
    }
    console.log({
      from: stats.days[0]?.date,
      through: stats.days.at(-1)?.date,
      contributions: stats.contributions,
      activeDays: stats.activeDays,
      commits: stats.commits,
      peak: stats.peak,
      publicRepos: stats.repositories,
      publicPRs: stats.pullRequests,
      allTime: details?.streak.total,
      longest: details?.streak.longest,
    });
  } catch (error) {
    console.error(
      error instanceof ProviderError && !error.transient
        ? "GitHub access rejected. Check the token, OAuth scope header and restricted activity."
        : "Live verification failed. Check connectivity, GitHub availability and response completeness.",
    );
    process.exitCode = 1;
  }
}
