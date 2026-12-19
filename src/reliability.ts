import { setTimeout as delay } from "node:timers/promises";
import { ProviderError } from "./activity.js";

export function classifyFailure(
  response: Pick<Response, "status" | "headers">,
  now = Date.now(),
) {
  const { status, headers } = response;
  const exhausted = headers.get("x-ratelimit-remaining") === "0";
  const hint = headers.get("retry-after");
  if (
    status === 429 ||
    (status === 403 && (exhausted || hint !== null)) ||
    (status === 503 && hint !== null)
  ) {
    const seconds = Number(hint);
    const retry = Number.isFinite(seconds)
      ? seconds * 1000
      : Date.parse(hint ?? "") - now;
    const reset = exhausted
      ? Number(headers.get("x-ratelimit-reset")) * 1000 - now
      : 0;
    const wait = Math.max(
      Number.isFinite(retry) ? retry : 0,
      Number.isFinite(reset) ? reset : 0,
    );
    return new ProviderError(true, "limited", wait > 0 ? wait : 60_000);
  }
  return status === 408 || status >= 500
    ? new ProviderError(true, "transport")
    : new ProviderError(false);
}

export type ServiceEvent =
  "hit" | "joined" | "refresh" | "failure" | "retry" | "limited" | "cooldown";
export type Observe = (event: ServiceEvent) => void;

// Only the leader of a coalesced refresh can retry. A quota pause covers both caches.
export function createGuard(
  now: () => Date,
  observe: Observe,
  sleep: (ms: number) => Promise<void> = delay,
) {
  let resumeAt = 0;
  return async function run<T>(operation: () => Promise<T>): Promise<T> {
    const started = +now();
    for (let attempt = 0; ; attempt++) {
      const remaining = resumeAt - +now();
      if (remaining > 0) {
        observe("cooldown");
        throw new ProviderError(true, "limited", remaining);
      }
      observe("refresh");
      try {
        return await operation();
      } catch (error) {
        observe("failure");
        if (!(error instanceof ProviderError)) throw error;
        if (error.reason === "limited") {
          observe("limited");
          resumeAt = Math.max(resumeAt, +now() + error.retryAfterMs);
        }
        if (
          error.reason !== "transport" ||
          attempt !== 0 ||
          +now() - started >= 2500
        )
          throw error;
        observe("retry");
        await sleep(100 + Math.floor(Math.random() * 201));
      }
    }
  };
}
