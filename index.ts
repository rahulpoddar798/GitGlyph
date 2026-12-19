import express from "express";
import { createApp } from "./src/app.js";
import { published } from "./src/providers/published.js";
import { github } from "./src/providers/github.js";
import { publicDays } from "./src/providers/cli.js";
import { username } from "./src/activity.js";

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
    backup: direct ? snapshot : undefined,
  }),
);
export default app;
