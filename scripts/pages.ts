import { mkdir, writeFile, copyFile } from "node:fs/promises";
import { DOMParser } from "@xmldom/xmldom";
import { liveProvider } from "../src/providers/github.js";
import { cards } from "../src/renderers/dashboard.js";
import { createService } from "../src/service.js";
import { username } from "../src/activity.js";
import { serializePublicCard } from "../src/providers/published.js";

const card = await createService(liveProvider())(true);
if (card.state !== "live" || !card.details)
  throw Error("A complete fresh snapshot is required");
const stamp =
  card.fetchedAt.toISOString().slice(0, 16).replace("T", " ") + " UTC";
const parser = new DOMParser({
  onError: () => {
    throw Error("Invalid SVG");
  },
});
const labels = {
  stats: "Contribution calendar",
  monthly: "Monthly contributions",
  activity: "Recent repository activity",
  streak: "Contribution streak",
  languages: "Most used languages",
  repos: "Public repositories",
};
await mkdir("site/api", { recursive: true });
const snapshot = serializePublicCard(card);
if (process.env.GITHUB_TOKEN && snapshot.includes(process.env.GITHUB_TOKEN))
  throw Error("Unexpected snapshot content");
await writeFile("site/api/snapshot.json", snapshot);
for (const [key, render] of Object.entries(cards)) {
  const svg = render(card).replaceAll("LIVE · ", "AS OF · ");
  if (
    !svg.includes("AS OF · ") ||
    /<script|href\s*=|<!DOCTYPE|<!ENTITY|\son\w+=/i.test(svg) ||
    (process.env.GITHUB_TOKEN && svg.includes(process.env.GITHUB_TOKEN)) ||
    parser.parseFromString(svg, "image/svg+xml").documentElement?.localName !==
      "svg"
  )
    throw Error("Refusing invalid output for " + key);
  await writeFile("site/api/" + key + ".svg", svg);
}
for (const file of ["CREDITS.txt", "DEVICON-LICENSE.txt"])
  await copyFile("licenses/" + file, "site/" + file);
const images = (
  ["stats", "streak", "languages", "monthly", "activity", "repos"] as const
)
  .map(
    (key) =>
      `<a class="${key}" href="api/${key}.svg"><img src="api/${key}.svg" alt="${labels[key]}"></a>`,
  )
  .join("\n");
await writeFile(
  "site/index.html",
  `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>GitGlyph · @${username}</title>
<style>
*{box-sizing:border-box}body{max-width:948px;margin:auto;padding:32px 24px;color:#f7f6ff;background:#0d1117;font:16px/1.5 Arial,sans-serif}
nav,footer{display:flex;align-items:center;gap:18px;flex-wrap:wrap}nav strong{margin-right:auto;color:#6de3e5;font:700 20px Consolas,monospace}
a{color:#bb9bff;text-decoration:none}a:hover{text-decoration:underline}a:focus-visible{outline:2px solid #6de3e5}
h1{font-size:clamp(25px,5vw,40px);letter-spacing:-.04em;margin:38px 0 4px}p,footer{color:#b3bad6;font-size:14px;margin:0 0 24px}
main{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:20px;margin-bottom:26px}
img{display:block;width:100%}.stats{grid-column:1/-1}.repos{grid-column:1/-1;width:calc(50% - 10px);justify-self:center}
@media(max-width:680px){body{padding:20px 12px}main{grid-template-columns:1fr;gap:12px}.repos{width:100%}}
</style></head>
<body><nav><strong>GitGlyph</strong><a href="https://github.com/${username}">Profile</a><a href="https://github.com/${username}/GitGlyph">Source</a></nav>
<h1>@${username} on GitHub</h1><p>Public activity as of ${stamp}. Select a card for the full-size SVG.</p>
<main>${images}</main><footer><a href="api/dashboard.svg">Full dashboard</a><a href="CREDITS.txt">Credits</a><a href="DEVICON-LICENSE.txt">Icon license</a></footer></body></html>`,
);
console.log("Verified and rendered seven public SVGs at " + stamp);
