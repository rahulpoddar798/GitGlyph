import express, { type Response } from "express";
import { z } from "zod";
import {
  type ActivityProvider,
  githubLogin,
  username,
  ProviderError,
} from "./activity.js";
import {
  cacheUntil,
  createService,
  perAccount,
  staleAfterMs,
  withBackup,
  type Card,
} from "./service.js";
import { monitor, type Options } from "./monitor.js";
import { builder } from "./builder.js";
import { cards } from "./renderers/dashboard.js";
import { unavailable } from "./renderers/activity.js";
import { leetcodeLogin, leetcodeUsername } from "./leetcode.js";
import { createLeetcodeService, liveRefreshMs } from "./leetcode-service.js";
import { type LeetcodeProvider, leetcodeDemo } from "./providers/leetcode.js";
import { leetcodeCards, leetcodeUnavailable } from "./renderers/leetcode.js";

const input = z.strictObject({ username: githubLogin });
const leetcodeInput = z.strictObject({ username: leetcodeLogin });

function failure(res: Response, error: unknown, image: string) {
  res.locals.state = "unavailable";
  if (error instanceof ProviderError && error.retryAfterMs > 0)
    res.set("Retry-After", String(Math.ceil(error.retryAfterMs / 1000)));
  const status =
    error instanceof ProviderError
      ? error.reason === "not-found"
        ? 404
        : error.transient
          ? 503
          : 502
      : 500;
  return res.status(status).set("Cache-Control", "no-store").send(image);
}

export function createApp(
  provider: ActivityProvider,
  now = () => new Date(),
  options: Options & {
    backup?: ActivityProvider;
    publicGithub?: ActivityProvider;
    builderOrigin?: string;
    leetcode?: LeetcodeProvider;
  } = {},
) {
  const app = express();
  const monitoring = monitor(now, options);
  const leetcode =
    options.leetcode ??
    (!options.hosted && provider.mode === "demo" ? leetcodeDemo : undefined);
  const leetcodeFor =
    leetcode &&
    perAccount((login) =>
      createLeetcodeService(leetcode, now, monitoring.observe, login),
    );
  const publicSource = options.publicGithub;
  const githubFor =
    publicSource &&
    perAccount((login) =>
      createService(publicSource, now, monitoring.observe, undefined, login),
    );
  // Never share the maintainer's credentials, backup or offline data with other accounts.
  const ownerCard = options.backup
    ? withBackup(
        createService(provider, now, monitoring.observe, 60_000),
        createService(options.backup, now, monitoring.observe, 30_000),
        now,
      )
    : createService(provider, now, monitoring.observe);
  const rendered = new WeakMap<Card, Map<string, string>>();
  app.disable("x-powered-by");
  app.disable("etag");
  app.use(monitoring.track);
  app.use((req, res, next) => {
    res.set("Cache-Control", "no-store");
    res.set("X-Content-Type-Options", "nosniff");
    res.set(
      "Content-Security-Policy",
      "default-src 'none'; base-uri 'none'; frame-ancestors 'none'",
    );
    res.set("Referrer-Policy", "no-referrer");
    if (req.url.length > 512)
      return res.status(414).json({ error: "URI too long" });
    next();
  });
  app.get("/api/health", (_req, res) => {
    res.json({ status: "ok", mode: provider.mode });
  });
  if (!options.hosted) app.get("/api/metrics", monitoring.metrics);
  app.use(monitoring.limit);
  if (publicSource) {
    app.get("/builder", builder(options.builderOrigin));
    app.get("/favicon.svg", (_req, res) =>
      res
        .type("image/svg+xml")
        .send(
          '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 18 18"><path fill="#6de3e5" d="M0 0h8v8H0zM10 10h8v8h-8z"/><path fill="#bb9bff" d="M10 0h8v8h-8zM0 10h8v8H0z"/></svg>',
        ),
    );
  }
  for (const [name, render] of Object.entries(leetcodeCards))
    app.get("/api/" + name, async (req, res) => {
      const parsed = leetcodeInput.safeParse(req.query);
      if (!parsed.success)
        return res.status(400).json({ error: "Invalid username or query" });
      const login = parsed.data.username;
      if (leetcode?.source !== "live" && login !== leetcodeUsername)
        return res.status(404).json({ error: "Unsupported username" });
      res.type("image/svg+xml");
      try {
        if (!leetcodeFor || !leetcode) throw new ProviderError(true);
        const card = await leetcodeFor(login)();
        if (
          name === "practice" &&
          !card.stats.practice &&
          !card.stats.contest &&
          !card.stats.badges?.length
        )
          throw new ProviderError(true);
        res.locals.state = card.state;
        res.set("X-GitGlyph-Source", "leetcode-" + leetcode.source);
        res.set("X-GitGlyph-State", card.state);
        if (leetcode.source === "live" && card.state !== "stale")
          res.set(
            "X-GitGlyph-Refresh-At",
            new Date(+card.fetchedAt + liveRefreshMs).toISOString(),
          );
        return res.send(render(card));
      } catch (error) {
        return failure(res, error, leetcodeUnavailable(name === "practice"));
      }
    });
  for (const [name, render] of Object.entries(cards))
    app.get("/api/" + name, async (req, res) => {
      const parsed = input.safeParse(req.query);
      if (!parsed.success)
        return res.status(400).json({ error: "Invalid username or query" });
      const login = parsed.data.username;
      const getCard = login === username ? ownerCard : githubFor?.(login);
      if (!getCard)
        return res.status(404).json({ error: "Unsupported username" });
      res.type("image/svg+xml");
      try {
        const publicOnly = login !== username || publicSource === provider;
        const card = await getCard(
          name !== "stats" &&
            name !== "monthly" &&
            !(publicOnly && name === "streak"),
        );
        res.locals.state = card.state;
        res.set(
          "X-GitGlyph-State",
          card.state === "live" && card.stats.publishedAt
            ? "snapshot"
            : card.state,
        );
        if (options.hosted)
          res.set(
            "X-GitGlyph-Source",
            card.stats.publishedAt
              ? "snapshot"
              : card.state === "stale"
                ? "last-good"
                : card.stats.publicLogin
                  ? "github-public"
                  : "github",
          );
        const images = rendered.get(card) ?? new Map<string, string>();
        let svg = images.get(name);
        if (!svg) {
          svg = render(card);
          images.set(name, svg);
          rendered.set(card, images);
        }
        if (card.state !== "stale") {
          const time = now();
          const midnight = Date.UTC(
            time.getUTCFullYear(),
            time.getUTCMonth(),
            time.getUTCDate() + 1,
          );
          const remaining = Math.min(
            midnight - +time,
            card.stats.publishedAt
              ? Date.parse(card.stats.publishedAt) + staleAfterMs - +time
              : Infinity,
            cacheUntil(card) - +time,
          );
          if (options.hosted)
            res.set(
              "Vercel-CDN-Cache-Control",
              "public, s-maxage=" +
                Math.min(300, Math.max(0, Math.floor(remaining / 1000))),
            );
          res.set(
            "Cache-Control",
            "public, max-age=" + Math.max(0, Math.floor(remaining / 1000)),
          );
        }
        return res.send(svg);
      } catch (error) {
        return failure(res, error, unavailable());
      }
    });
  app.use((_req, res) => {
    res.status(404).json({ error: "Unknown endpoint" });
  });
  return app;
}
