import express from "express";
import { createApp } from "./src/app.js";
import { published } from "./src/providers/published.js";
import { username } from "./src/activity.js";

const app = express();
app.disable("x-powered-by");
app.get("/", (_req, res) =>
  res.redirect("/api/dashboard?username=" + username),
);
app.use(createApp(published(), undefined, { hosted: true }));
export default app;
