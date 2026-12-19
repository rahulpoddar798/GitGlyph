import { z } from "zod";
import { createApp } from "./app.js";
import { fixture } from "./providers/fixture.js";
import { liveProvider } from "./providers/github.js";

const config = z
  .object({
    DATA_MODE: z.enum(["demo", "live"]).default("demo"),
    PORT: z.coerce.number().int().min(1).max(65535).default(3000),
    REQUESTS_PER_MINUTE: z.coerce
      .number()
      .int()
      .min(1)
      .max(100000)
      .default(120),
  })
  .safeParse(process.env);

if (!config.success)
  throw new Error("Check DATA_MODE, PORT and REQUESTS_PER_MINUTE");
const { DATA_MODE, PORT, REQUESTS_PER_MINUTE } = config.data;
const provider = DATA_MODE === "live" ? liveProvider() : fixture;
const log = (record: Record<string, unknown>) =>
  console.log(JSON.stringify(record));
const server = createApp(provider, undefined, {
  requestsPerMinute: REQUESTS_PER_MINUTE,
  log,
}).listen(PORT, "127.0.0.1", () => {
  log({ event: "listening", mode: provider.mode, port: PORT });
});
server.headersTimeout = 10000;
server.requestTimeout = 15000;
let stopping = false;
function shutdown() {
  if (stopping) return;
  stopping = true;
  log({ event: "stopping" });
  server.close(() => log({ event: "stopped" }));
  setTimeout(() => server.closeAllConnections(), 25000).unref();
}
process.once("SIGINT", shutdown);
process.once("SIGTERM", shutdown);
