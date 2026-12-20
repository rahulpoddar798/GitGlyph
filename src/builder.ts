import { randomUUID } from "node:crypto";
import type { RequestHandler } from "express";
import { z } from "zod";
import { githubLogin } from "./activity.js";
import { leetcodeLogin } from "./leetcode.js";
import { escapeXml } from "./renderers/activity.js";
import type { cards } from "./renderers/dashboard.js";
import type { leetcodeCards } from "./renderers/leetcode.js";

const github = {
  stats: "Contribution calendar",
  dashboard: "Full GitHub dashboard",
  monthly: "Monthly contributions",
  streak: "Contribution streak",
  languages: "Languages",
  activity: "Recent activity",
  repos: "Public repositories",
} satisfies Record<keyof typeof cards, string>;
const leetcode = {
  leetcode: "Problems by difficulty",
  practice: "Practice and contests",
} satisfies Record<keyof typeof leetcodeCards, string>;
const choices = { both: "Both LeetCode cards", ...leetcode };
const query = z.strictObject({
  github: githubLogin.or(z.literal("")).default(""),
  leetcode: leetcodeLogin.or(z.literal("")).default(""),
  card: z.enum(Object.keys(github) as [keyof typeof github]).default("stats"),
  practice: z.enum(["both", "leetcode", "practice"]).default("both"),
});

function options(items: Record<string, string>, selected: string) {
  return Object.entries(items)
    .map(
      ([key, name]) =>
        `<option value="${key}"${key === selected ? " selected" : ""}>${name}</option>`,
    )
    .join("");
}

export function builder(base = "https://gitglyph.vercel.app"): RequestHandler {
  const origin = new URL(base);
  if (
    origin.protocol !== "https:" ||
    origin.username ||
    origin.password ||
    origin.href !== origin.origin + "/"
  )
    throw Error("Expected a public HTTPS origin");
  return (req, res) => {
    const parsed = query.safeParse(req.query);
    if (!parsed.success)
      return res
        .status(400)
        .send(
          "Check the public usernames and card selection. Enter handles without @ or profile URLs.",
        );
    const { github: gh, leetcode: lc, card, practice } = parsed.data;
    const example = !gh && !lc;
    const images: {
      path: string;
      alt: string;
      profile: string;
      wide: boolean;
    }[] = [];
    if (gh || example) {
      const login = gh || "torvalds";
      images.push({
        path: "/api/" + card + "?username=" + login,
        alt: github[card] + " for @" + login,
        profile: "https://github.com/" + login,
        wide: card === "stats" || card === "dashboard",
      });
    }
    if (lc)
      for (const [key, title] of Object.entries(leetcode)) {
        if (practice === "both" || practice === key)
          images.push({
            path: "/api/" + key + "?username=" + lc,
            alt: "LeetCode " + title.toLowerCase() + " for @" + lc,
            profile: "https://leetcode.com/u/" + lc + "/",
            wide: false,
          });
      }
    const markdown = images
      .map(
        ({ path, alt, profile }) =>
          `[![${alt}](${origin.origin}${path})](${profile})`,
      )
      .join("\n\n");
    const nonce = randomUUID();
    res.set(
      "Content-Security-Policy",
      `default-src 'none'; img-src 'self'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'`,
    );
    return res.type("html").send(`<!doctype html>
<html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<title>GitGlyph · README card builder</title>
<style nonce="${nonce}">
*{box-sizing:border-box}
body{margin:0;background:#0d101c;color:#f7f6ff;font:16px/1.55 system-ui,sans-serif;color-scheme:dark}
header,main{max-width:1180px;margin:auto;padding:0 5%}
header,.row{display:flex;justify-content:space-between;align-items:center;gap:12px}
header{height:84px;border-bottom:1px solid #292c45}
strong{display:flex;align-items:center;gap:12px;font-size:21px;letter-spacing:-.7px}
.logo{width:8px;height:8px;border-radius:2px;background:#6de3e5;box-shadow:11px 0 #bb9bff,0 11px #9672e6,11px 11px #6de3e5;margin:0 12px 11px 0}
main{padding-bottom:48px}h1{font-size:clamp(32px,5vw,50px);line-height:1.12;letter-spacing:-.045em;margin:42px 0 10px}
p{margin:0 0 30px;color:#b3bad6}
a{color:#6de3e5;text-underline-offset:4px;font-size:14px}
.grid{display:grid;grid-template-columns:302px minmax(0,1fr);gap:30px;align-items:start}
form,article{background:#15182b;border:1px solid #303352;border-radius:16px;padding:22px}
h2{font:700 12px/1.6 Consolas,monospace;letter-spacing:1.5px;text-transform:uppercase;margin:0;color:#c9a1ff}
label{display:block;font-size:14px;font-weight:600;margin:20px 0 6px}
input,select,textarea,button{width:100%;border:1px solid #393e61;border-radius:8px;background:#0d101c;color:inherit;font:inherit;font-size:14px;padding:11px 12px}
select{margin-top:8px}
:focus-visible{outline:2px solid #6de3e5;outline-offset:2px}
button{cursor:pointer;background:#6de3e5;color:#0d101c;font-weight:700;border:0;margin-top:22px}
button:hover{background:#9df3ef}
#copy{width:auto;font-size:13px;margin:0;padding:8px 14px}
small{display:block;font-size:13px;color:#b3bad6;margin-top:14px}
article{background:#0d1117;margin-bottom:20px}
.preview{display:flex;gap:12px;flex-wrap:wrap;margin-top:18px;justify-content:center}
img{width:100%;max-width:440px;height:auto;display:block}
img.wide{max-width:900px}
textarea{display:block;resize:vertical;color:#d5ddf8;font:13px/1.65 Consolas,monospace;margin-top:14px;overflow-wrap:anywhere}
@media(max-width:760px){.grid{grid-template-columns:1fr;gap:20px}header{height:64px}h1{margin-top:26px}form,article{padding:16px}}
</style></head>
<body><header><strong><span class="logo"></span>GitGlyph</strong><a href="https://github.com/rahulpoddar798/GitGlyph#readme">View docs ↗</a></header>
<main><h1>Build your profile cards</h1>
<p>Enter either public username or both. Preview the cards, then copy the Markdown into your GitHub README.</p>
<div class="grid"><form method="get" action="/builder">
<h2>Public profiles</h2>
<label for="gh">GitHub username</label>
<input id="gh" name="github" value="${escapeXml(gh)}" maxlength="39" pattern="[a-zA-Z0-9]+(-[a-zA-Z0-9]+)*" placeholder="octocat" autocapitalize="off" spellcheck="false">
<select name="card" aria-label="GitHub card">${options(github, card)}</select>
<label for="lc">LeetCode username</label>
<input id="lc" name="leetcode" value="${escapeXml(lc)}" maxlength="39" pattern="[A-Za-z0-9_][A-Za-z0-9_\\-]*" placeholder="Your LeetCode handle" autocapitalize="off" spellcheck="false">
<select name="practice" aria-label="LeetCode cards">${options(choices, practice)}</select>
<button>Preview cards →</button>
<small>Use handles only. LeetCode lookups send the handle to LeetCode Stats API and LeetPulse.</small>
</form><section>
<article><h2>${example ? "Example · @torvalds" : "Preview"}</h2>
<div class="preview">${images.map(({ path, alt, wide }) => `<img class="${wide ? "wide" : ""}" src="${escapeXml(path)}" alt="${escapeXml(alt)}">`).join("")}</div>
<small id="note" role="status">${example ? "Enter a username to generate your own Markdown." : "Updates are checked on demand. GitHub may keep a cached image longer."}</small>
</article>
${
  example
    ? ""
    : `<article><div class="row"><h2>README.md</h2><button id="copy" type="button" aria-live="polite">Copy Markdown</button></div>
<textarea readonly aria-label="README Markdown" rows="${Math.min(10, images.length * 3 + 1)}">${escapeXml(markdown)}</textarea>
<small>Paste into the README of your public profile repository and commit the change.</small></article>`
}
</section></div></main>
<script nonce="${nonce}">
const copy = document.getElementById("copy");
if(copy) copy.addEventListener("click", async () => {
 const field = document.querySelector("textarea");
 try {await navigator.clipboard.writeText(field.value); copy.textContent="Copied ✓"}
 catch {field.focus();field.select();copy.textContent="Selected · copy manually"}
});
function unavailable(){document.getElementById("note").textContent="A card could not load. Check the handle or try again later."}
for(const image of document.images){
 image.addEventListener("error",unavailable);
 if(image.complete && !image.naturalWidth)unavailable();
}
</script></body></html>`);
  };
}
