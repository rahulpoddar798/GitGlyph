import express from "express";
import { createApp } from "./src/app.js";
import { published } from "./src/providers/published.js";
import { github } from "./src/providers/github.js";
import { publicGithub } from "./src/providers/public-github.js";
import { publicDays } from "./src/providers/cli.js";
import { username } from "./src/activity.js";
import { leetcodeFeed } from "./src/providers/leetcode.js";
import { leetcodeLive } from "./src/providers/leetcode-live.js";

const app = express();
app.disable("x-powered-by");
app.get("/", (_req, res) =>
  res.redirect("/api/dashboard?username=" + username),
);
const token = process.env.GITGLYPH_PUBLIC_TOKEN?.trim();
const snapshot = published();
const direct = token?.startsWith("github_pat_")
  ? github(token, fetch, 5000, publicDays, "public-read")
  : undefined;
app.use(
  createApp(direct ?? snapshot, undefined, {
    hosted: true,
    publicGithub: publicGithub(),
    builderOrigin: process.env.GITGLYPH_ORIGIN,
    leetcode:
      process.env.LEETCODE_MODE === "live"
        ? leetcodeLive()
        : process.env.LEETCODE_MODE === "github"
          ? leetcodeFeed()
          : undefined,
    backup: direct ? snapshot : undefined,
  }),
);
export default app;
