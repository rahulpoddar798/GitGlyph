import express from "express";
import { existsSync } from "node:fs";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { dirname } from "node:path";
import { pathToFileURL } from "node:url";
import { createApp } from "../src/app.js";
import {
  calculateLeetcode,
  leetcodeLogin,
  leetcodeUsername,
} from "../src/leetcode.js";
import { fixture } from "../src/providers/fixture.js";
import { leetcodeFile, localSnapshot } from "../src/providers/leetcode.js";
import { leetcodeLive } from "../src/providers/leetcode-live.js";

const host = "127.0.0.1:3001";
const origin = "http://" + host;

// This writer is a separate loopback-only tool, never mounted by the API.
export function editor(
  file = localSnapshot,
  live = leetcodeLive(),
  now = () => new Date(),
) {
  const app = express();
  app.disable("x-powered-by");
  app.use((req, res, next) => {
    res.set("Cache-Control", "no-store");
    res.set(
      "Content-Security-Policy",
      "default-src 'self'; img-src 'self' blob:; style-src 'self' 'unsafe-inline'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
    );
    if (req.headers.host !== host) return res.sendStatus(403);
    next();
  });
  app.get("/", async (req, res) => {
    const login = leetcodeLogin.safeParse(
      req.query.username ?? leetcodeUsername,
    );
    if (!login.success)
      return res.status(400).send("Invalid LeetCode username");
    const page = await readFile(
      new URL("./tracker.html", import.meta.url),
      "utf8",
    );
    res.send(page.replaceAll("{{username}}", login.data));
  });
  app.get("/tracker.js", (_, res) =>
    res.sendFile(import.meta.dirname + "/tracker.js"),
  );
  app.get("/manual", async (_, res) => {
    const html = await readFile(
      new URL("./leetcode.html", import.meta.url),
      "utf8",
    );
    res.send(
      html
        .replace("{{saved}}", String(existsSync(file)))
        .replaceAll("{{username}}", leetcodeUsername),
    );
  });
  app.get("/editor.js", (_, res) =>
    res.sendFile(import.meta.dirname + "/editor.js"),
  );
  app.post(
    "/save",
    (req, res, next) => {
      if (req.headers.origin !== origin || !req.is("application/json"))
        return res.sendStatus(403);
      next();
    },
    express.json({ limit: "2kb" }),
    async (req, res) => {
      const now = new Date();
      const input = {
        ...req.body,
        username: leetcodeUsername,
        observedAt: now.toISOString(),
      };
      // Construct a new object, so no pasted text or unexpected fields are persisted.
      let data;
      try {
        const { solved, ...profile } = calculateLeetcode(input);
        if (!profile.practice) return res.sendStatus(400);
        data = profile;
      } catch {
        return res.sendStatus(400);
      }
      const temp = file + "." + randomUUID() + ".tmp";
      await mkdir(dirname(file), { recursive: true });
      await writeFile(temp, JSON.stringify(data, null, 2) + "\n", {
        flag: "wx",
      });
      await rename(temp, file);
      res.sendStatus(204);
    },
  );
  app.use("/demo", createApp(fixture));
  app.use(
    "/manual",
    createApp(fixture, undefined, { leetcode: leetcodeFile(file) }),
  );
  app.use(createApp(fixture, now, { leetcode: live }));
  app.use(((error, _req, res, _next) => {
    res.sendStatus(error instanceof SyntaxError ? 400 : 500);
  }) satisfies express.ErrorRequestHandler);
  return app;
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  editor().listen(3001, "127.0.0.1", () =>
    console.log(
      "Open " +
        origin +
        " to sync your public LeetCode cards. Ctrl+C stops the tracker.",
    ),
  );
}
