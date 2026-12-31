import type { Fianto, FiantoEvent } from '@fianto/sdk';
import { signWebhook } from '@fianto/sdk/webhooks';
import { UsageError } from '../config.js';
import { formatDuration } from '../duration.js';
import type { Deps } from '../main.js';

export interface TailOptions {
  forwardTo: string;
  secret: string;
  sinceMs: number;
  type?: string;
  intervalMs: number;
}

const MAX_SEEN = 10_000;

function remember(seen: Set<string>, id: string): void {
  seen.add(id);
  if (seen.size > MAX_SEEN) {
    const oldest = seen.values().next().value;
    if (oldest !== undefined) seen.delete(oldest);
  }
}

function toDeliveryEnvelope(event: FiantoEvent): { id: string; type: string; timestamp: string; network?: string; data: unknown } {
  const network = (event as { network?: string }).network;
  return {
    id: event.id,
    type: event.type,
    timestamp: event.timestamp,
    ...(network === undefined ? {} : { network }),
    data: event.data,
  };
}

const REDIRECTS = new Set([301, 302, 303, 307, 308]);

function isRedirect(response: Response): boolean {
  return response.type === 'opaqueredirect' || REDIRECTS.has(response.status);
}

async function forwardEvent(
  event: FiantoEvent,
  secret: string,
  forwardTo: string,
  deps: Pick<Deps, 'fetch' | 'now' | 'output'>,
): Promise<void> {
  const { body, headers } = await signWebhook({ event: toDeliveryEnvelope(event), secret });
  const startedAt = deps.now();
  try {
    const response = await deps.fetch(forwardTo, { method: 'POST', headers, body, redirect: 'manual' });
    if (isRedirect(response)) {
      deps.output.out(`✗ ${event.type} ${event.id} redirect not followed: set --forward-to to the final URL`);
      return;
    }
    const elapsedMs = deps.now() - startedAt;
    deps.output.out(`→ ${response.status} ${event.type} ${event.id} ${elapsedMs}ms`);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    deps.output.out(`✗ ${event.type} ${event.id} ${message}`);
  }
}

/**
 * Polls `GET v1/events` and forwards new events to a local URL, signed as fianto would sign them.
 * Runs until `deps.signal` aborts (Ctrl-C in the CLI, see `bin.ts`). Since one poll can gather far
 * more than one page (A6 follows `next_cursor` until it catches up — with a wide `--since`, that
 * can be thousands of events), the forward loop rechecks the signal before each event: whichever
 * forward is already in flight when Ctrl-C lands always finishes (forwards are sequential, never
 * concurrent — nothing preempts an `await` mid-flight), but nothing already-gathered-but-not-yet-
 * sent from that same batch goes out afterward. `bin.ts` then exits 130; a second Ctrl-C exits
 * immediately instead of waiting for that. At-most-once per process: a crash or restart
 * re-forwards nothing already delivered and may miss events during the gap — this is a dev
 * convenience, not a delivery guarantee.
 */
export async function eventsTail(
  client: Fianto,
  options: TailOptions,
  deps: Pick<Deps, 'fetch' | 'now' | 'sleep' | 'output' | 'signal'>,
): Promise<void> {
  if (!/^https?:\/\//.test(options.forwardTo)) {
    throw new UsageError(`--forward-to must be an http:// or https:// URL, got: ${options.forwardTo}`);
  }

  const startedAt = deps.now();
  const threshold = startedAt - options.sinceMs;
  const seen = new Set<string>();

  deps.output.out(
    `Forwarding events from the last ${formatDuration(options.sinceMs)} to ${options.forwardTo} (Ctrl-C to stop)`,
  );

  while (!deps.signal?.aborted) {
    const candidates: FiantoEvent[] = [];
    const gathered = new Set<string>();
    let cursor: string | undefined;
    let pollFailed = false;

    for (;;) {
      let page: Awaited<ReturnType<Fianto['events']['list']>>;
      try {
        page = await client.events.list({ limit: 100, type: options.type, cursor });
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        deps.output.out(`✗ poll failed: ${message}`);
        pollFailed = true;
        break;
      }
      const fresh = page.items.filter(
        (event) => !seen.has(event.id) && !gathered.has(event.id) && Date.parse(event.timestamp) >= threshold,
      );
      for (const event of fresh) gathered.add(event.id);
      candidates.push(...fresh);
      if (fresh.length === 0 || page.next_cursor === null || page.items.length === 0) break;
      cursor = page.next_cursor;
    }

    if (!pollFailed) {
      candidates.sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp));
      for (const event of candidates) {
        if (deps.signal?.aborted) break;
        await forwardEvent(event, options.secret, options.forwardTo, deps);
        remember(seen, event.id);
      }
    }

    await deps.sleep(options.intervalMs, deps.signal);
  }
}
