import { describe, expect, it, vi } from 'vitest';
import { main, type Deps } from './main.js';

function deps(overrides: Partial<Deps> = {}) {
  const lines: string[] = []; const errors: string[] = [];
  const client = {
    application: { retrieve: vi.fn(async () => ({ app_id: 'fian_app_1', name: 'Shop', merchant: { name: 'Acme' }, webhook: { status: 'ACTIVE', url: 'https://shop.test/wh' } })) },
    events: { list: vi.fn(), retrieve: vi.fn() },
    webhookEndpoint: { sendTestEvent: vi.fn() },
  };
  const d: Deps = {
    output: { out: (l) => lines.push(l), err: (l) => errors.push(l) },
    env: { FIANTO_APP_ID: 'fian_app_1', FIANTO_APP_SECRET: 'fian_sk_live_SECRETVALUE', FIANTO_BASE_URL: 'https://api.test' },
    makeClient: vi.fn(() => client as never),
    fetch: vi.fn() as never, now: () => 0, sleep: async () => {},
    ...overrides,
  };
  return { d, lines, errors, client };
}

describe('main', () => {
  it('prints usage and exits 2 for an unknown command', async () => {
    const { d, errors } = deps();
    expect(await main(['nope'], d)).toBe(2);
    expect(errors.join('\n')).toContain('Usage: fianto <command> [options]');
  });

  it('runs whoami with env credentials', async () => {
    const { d, lines } = deps();
    expect(await main(['whoami'], d)).toBe(0);
    expect(lines).toEqual(['Application  Shop (fian_app_1)', 'Merchant     Acme', 'Webhook      ACTIVE https://shop.test/wh']);
  });

  it('prefers flags over env and names a missing credential', async () => {
    const { d, errors } = deps({ env: {} });
    expect(await main(['whoami', '--app-id', 'a'], d)).toBe(2);
    expect(errors.join('\n')).toMatch(/--app-secret|FIANTO_APP_SECRET/);
  });

  // Review Focus 3
  it('never prints the app secret, even in errors', async () => {
    const { d, lines, errors, client } = deps();
    client.application.retrieve.mockRejectedValue(Object.assign(new Error('bad creds'), { code: 'invalid_api_credentials', requestId: 'req_12345678', status: 401 }));
    await main(['whoami'], d);
    await main(['--help'], d);
    expect([...lines, ...errors].join('\n')).not.toContain('SECRETVALUE');
  });

  it('reports an API error with code and request id and exits 1', async () => {
    const { APIError } = await import('@fianto/sdk');
    const { d, errors, client } = deps();
    client.application.retrieve.mockRejectedValue(new APIError(401, { code: 'invalid_api_credentials', message: 'Bad credentials', request_id: 'req_abcdefgh' }, new Headers()));
    expect(await main(['whoami'], d)).toBe(1);
    expect(errors.join('\n')).toContain('invalid_api_credentials');
    expect(errors.join('\n')).toContain('req_abcdefgh');
  });

  describe('the network the app secret is for (real client, as bin.ts builds it)', () => {
    async function realClient(env: Record<string, string>, argv: string[]) {
      const { Fianto } = await import('@fianto/sdk');
      const urls: string[] = [];
      const fetchSpy = vi.fn(async (url: string | URL | Request) => {
        urls.push(String(url));
        return new Response(JSON.stringify({ app_id: 'fian_app_1', name: 'Shop', merchant: { name: 'Acme' }, webhook: null }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      });
      const { d, errors } = deps({
        env,
        makeClient: (c) =>
          new Fianto({
            appId: c.appId,
            appSecret: c.appSecret,
            fetch: fetchSpy as never,
            ...(c.baseUrl ? { baseUrl: c.baseUrl } : {}),
            ...(c.network ? { network: c.network } : {}),
          }),
      });
      const code = await main(argv, d);
      return { code, urls, errors };
    }

    it('sends a test key to the devnet API when no network is set', async () => {
      const { code, urls } = await realClient({ FIANTO_APP_ID: 'fian_app_1', FIANTO_APP_SECRET: 'fian_sk_test_SECRETVALUE' }, ['whoami']);
      expect(code).toBe(0);
      expect(urls[0]).toMatch(/^https:\/\/devnet-api\.fianto\.xyz\/v1\/application/);
    });

    it('sends a live key to the mainnet API when no network is set (unchanged)', async () => {
      const { code, urls } = await realClient({ FIANTO_APP_ID: 'fian_app_1', FIANTO_APP_SECRET: 'fian_sk_live_SECRETVALUE' }, ['whoami']);
      expect(code).toBe(0);
      expect(urls[0]).toMatch(/^https:\/\/api\.fianto\.xyz\/v1\/application/);
    });

    it('refuses a test key with --network mainnet before any request, without printing the secret', async () => {
      const { code, urls, errors } = await realClient(
        { FIANTO_APP_ID: 'fian_app_1', FIANTO_APP_SECRET: 'fian_sk_test_SECRETVALUE' },
        ['whoami', '--network', 'mainnet'],
      );
      expect(code).toBe(1);
      expect(urls).toEqual([]);
      expect(errors.join('\n')).toContain('appSecret is a test key (fian_sk_test_) but network is "mainnet"');
      expect(errors.join('\n')).not.toContain('SECRETVALUE');
    });

    it('refuses a live key with FIANTO_NETWORK=devnet', async () => {
      const { code, errors } = await realClient(
        { FIANTO_APP_ID: 'fian_app_1', FIANTO_APP_SECRET: 'fian_sk_live_SECRETVALUE', FIANTO_NETWORK: 'devnet' },
        ['whoami'],
      );
      expect(code).toBe(1);
      expect(errors.join('\n')).toContain('appSecret is a live key (fian_sk_live_) but network is "devnet"');
    });
  });

  it('prints usage and exits 0 for --help without touching credentials', async () => {
    const { d, lines, errors } = deps({ env: {} });
    expect(await main(['--help'], d)).toBe(0);
    expect(lines.join('\n')).toContain('Usage: fianto <command> [options]');
    expect(errors).toEqual([]);
  });

  // B10
  it('prints the version and exits 0 for --version, without touching credentials', async () => {
    const { VERSION } = await import('./version.js');
    const { d, lines, errors } = deps({ env: {} });
    expect(await main(['--version'], d)).toBe(0);
    expect(lines).toEqual([VERSION]);
    expect(errors).toEqual([]);
  });

  it('prints the version and exits 0 for -v', async () => {
    const { VERSION } = await import('./version.js');
    const { d, lines } = deps({ env: {} });
    expect(await main(['-v'], d)).toBe(0);
    expect(lines).toEqual([VERSION]);
  });

  it('prints the cause of a top-level error on the same line, when one is present', async () => {
    const { d, errors, client } = deps();
    client.application.retrieve.mockRejectedValue(new Error('request failed', { cause: new Error('ECONNREFUSED') }));
    expect(await main(['whoami'], d)).toBe(1);
    expect(errors).toEqual(['request failed (cause: ECONNREFUSED)']);
  });

  it('omits the cause suffix when a top-level error carries none', async () => {
    const { d, errors, client } = deps();
    client.application.retrieve.mockRejectedValue(new Error('request failed'));
    expect(await main(['whoami'], d)).toBe(1);
    expect(errors).toEqual(['request failed']);
  });

  it('walks to the innermost cause across a multi-level chain, still on one line', async () => {
    const { d, errors, client } = deps();
    const root = new Error('ECONNREFUSED');
    const middle = new Error('network error', { cause: root });
    client.application.retrieve.mockRejectedValue(new Error('request failed', { cause: middle }));
    expect(await main(['whoami'], d)).toBe(1);
    expect(errors).toEqual(['request failed (cause: ECONNREFUSED)']);
  });

  it('stringifies a non-Error cause', async () => {
    const { d, errors, client } = deps();
    client.application.retrieve.mockRejectedValue(new Error('request failed', { cause: 'boom' }));
    expect(await main(['whoami'], d)).toBe(1);
    expect(errors).toEqual(['request failed (cause: boom)']);
  });
});

const SECRET = 'whsec_' + Buffer.alloc(32, 1).toString('base64');

describe('main: events tail, trigger, sign usage errors', () => {
  it('rejects events tail with no --forward-to and never calls the API', async () => {
    const { d, errors, client } = deps();
    expect(await main(['events', 'tail'], d)).toBe(2);
    expect(errors.join('\n')).toMatch(/--forward-to/);
    expect(client.events.list).not.toHaveBeenCalled();
  });

  it('rejects events tail with no --secret/FIANTO_WEBHOOK_SECRET', async () => {
    const { d, errors, client } = deps();
    expect(await main(['events', 'tail', '--forward-to', 'http://localhost:3000/wh'], d)).toBe(2);
    expect(errors.join('\n')).toMatch(/--secret|FIANTO_WEBHOOK_SECRET/);
    expect(client.events.list).not.toHaveBeenCalled();
  });

  it('rejects an invalid --since', async () => {
    const { d, errors } = deps();
    expect(await main(['events', 'tail', '--forward-to', 'http://localhost:3000/wh', '--secret', SECRET, '--since', 'nope'], d)).toBe(2);
    expect(errors.join('\n')).toMatch(/duration/i);
  });

  it('rejects an --interval below the 500ms minimum', async () => {
    const { d, errors } = deps();
    expect(await main(['events', 'tail', '--forward-to', 'http://localhost:3000/wh', '--secret', SECRET, '--interval', '10'], d)).toBe(2);
    expect(errors.join('\n')).toMatch(/--interval/);
  });

  it('rejects trigger with no event type', async () => {
    const { d, errors, client } = deps();
    expect(await main(['trigger'], d)).toBe(2);
    expect(errors.join('\n')).toContain('Usage: fianto <command> [options]');
    expect(client.webhookEndpoint.sendTestEvent).not.toHaveBeenCalled();
  });

  // Review Focus 4, at the main() level
  it('rejects trigger order.paid with no --forward-to and calls nothing', async () => {
    const { d, errors, client } = deps();
    expect(await main(['trigger', 'order.paid'], d)).toBe(2);
    expect(errors.join('\n')).toMatch(/--forward-to/);
    expect(client.webhookEndpoint.sendTestEvent).not.toHaveBeenCalled();
    expect(d.fetch).not.toHaveBeenCalled();
  });

  it('rejects trigger with an unknown type', async () => {
    const { d, errors } = deps();
    expect(await main(['trigger', 'nope.event'], d)).toBe(2);
    expect(errors.join('\n')).toMatch(/Unknown event type/);
  });

  it('runs trigger test.event end to end through main', async () => {
    const { d, lines, client } = deps();
    client.webhookEndpoint.sendTestEvent.mockResolvedValue({ event_id: 'evt_abc123' });
    expect(await main(['trigger', 'test.event'], d)).toBe(0);
    expect(lines).toEqual(['Sent test.event evt_abc123 to your registered endpoint']);
  });

  // Controller ruling: `trigger <type> --forward-to <url>` must not require API credentials.
  it('trigger with --forward-to never needs app credentials: empty env, makeClient never called', async () => {
    const fetch = vi.fn(async () => new Response('ok', { status: 200 }));
    const { d, lines } = deps({ env: {}, fetch: fetch as never });
    const code = await main(['trigger', 'order.paid', '--forward-to', 'http://localhost:3000/wh', '--secret', SECRET], d);
    expect(code).toBe(0);
    expect(d.makeClient).not.toHaveBeenCalled();
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(lines).toEqual(['→ 200 order.paid (local sample)']);
  });

  it('exits 2 with a usage line for an unknown --method', async () => {
    const fetch = vi.fn(async () => new Response('ok', { status: 200 }));
    const { d, errors } = deps({ env: {}, fetch: fetch as never });
    expect(await main(['trigger', 'order.paid', '--forward-to', 'http://localhost:3000/wh', '--secret', SECRET, '--method', 'x'], d)).toBe(2);
    expect(errors[0]).toBe('Invalid --method (x): expected crypto, card or paypal.');
    expect(errors.join('\n')).toContain('Usage: fianto <command> [options]');
    expect(errors.join('\n')).toContain('[--method crypto|card|paypal]');
    expect(fetch).not.toHaveBeenCalled();
  });

  it('runs trigger --method paypal end to end through main', async () => {
    const fetch = vi.fn(async () => new Response('ok', { status: 200 }));
    const { d, lines } = deps({ env: {}, fetch: fetch as never });
    expect(await main(['trigger', 'order.paid', '--forward-to', 'http://localhost:3000/wh', '--secret', SECRET, '--method', 'paypal'], d)).toBe(0);
    const [, init] = fetch.mock.calls[0]! as unknown as [string, RequestInit];
    expect(JSON.parse(init.body as string).data.payment).toMatchObject({ method: 'paypal', gateway: 'paypal', signature: null });
    expect(lines).toEqual(['→ 200 order.paid (local PayPal sample)']);
  });

  it('runs trigger --method card end to end through main', async () => {
    const fetch = vi.fn(async () => new Response('ok', { status: 200 }));
    const { d, lines } = deps({ env: {}, fetch: fetch as never });
    expect(await main(['trigger', 'subscription.renewed', '--forward-to', 'http://localhost:3000/wh', '--secret', SECRET, '--method', 'card'], d)).toBe(0);
    const [, init] = fetch.mock.calls[0]! as unknown as [string, RequestInit];
    expect(JSON.parse(init.body as string).data).toMatchObject({ method: 'card', currency: 'USD' });
    expect(lines).toEqual(['→ 200 subscription.renewed (local card sample)']);
  });

  it('exits 2 for trigger test.event --method card and never calls the API', async () => {
    const { d, errors, client } = deps();
    expect(await main(['trigger', 'test.event', '--method', 'card'], d)).toBe(2);
    expect(errors.join('\n')).toMatch(/--method/);
    expect(client.webhookEndpoint.sendTestEvent).not.toHaveBeenCalled();
  });

  it('rejects a trigger --forward-to that is not http(s), like events tail does', async () => {
    const { d, errors } = deps({ env: {} });
    expect(await main(['trigger', 'order.paid', '--forward-to', 'ftp://x', '--secret', SECRET], d)).toBe(2);
    expect(errors.join('\n')).toMatch(/http/i);
    expect(d.makeClient).not.toHaveBeenCalled();
  });

  it('rejects sign with malformed JSON in the payload file, naming the file', async () => {
    const { mkdtempSync, writeFileSync, rmSync } = await import('node:fs');
    const { tmpdir } = await import('node:os');
    const { join } = await import('node:path');
    const dir = mkdtempSync(join(tmpdir(), 'fianto-cli-main-sign-bad-'));
    const file = join(dir, 'bad.json');
    writeFileSync(file, 'not json');
    const { d, errors } = deps();
    const code = await main(['sign', '--payload', file, '--secret', SECRET], d);
    rmSync(dir, { recursive: true, force: true });
    expect(code).toBe(2);
    expect(errors.join('\n')).toContain(file);
  });

  it('rejects sign with no --payload', async () => {
    const { d, errors } = deps();
    expect(await main(['sign', '--secret', SECRET], d)).toBe(2);
    expect(errors.join('\n')).toMatch(/--payload/);
  });

  it('rejects sign with no --secret/FIANTO_WEBHOOK_SECRET', async () => {
    const { d, errors } = deps();
    expect(await main(['sign', '--payload', '/nonexistent.json'], d)).toBe(2);
    expect(errors.join('\n')).toMatch(/--secret|FIANTO_WEBHOOK_SECRET/);
  });

  it('runs sign end to end through main and never prints the secret', async () => {
    const { mkdtempSync, writeFileSync, rmSync } = await import('node:fs');
    const { tmpdir } = await import('node:os');
    const { join } = await import('node:path');
    const dir = mkdtempSync(join(tmpdir(), 'fianto-cli-main-sign-'));
    const file = join(dir, 'payload.json');
    writeFileSync(file, JSON.stringify({ id: 'evt_x', type: 'order.paid', timestamp: '2026-09-28T00:00:00Z', data: {} }));
    const { d, lines } = deps();
    const code = await main(['sign', '--payload', file, '--secret', SECRET], d);
    rmSync(dir, { recursive: true, force: true });
    expect(code).toBe(0);
    expect(lines.join('\n')).toContain('webhook-id: evt_x');
    expect(lines.join('\n')).not.toContain(SECRET);
  });

  // C16
  it('reads --secret-file (trimmed) end to end through main for sign', async () => {
    const { mkdtempSync, writeFileSync, rmSync } = await import('node:fs');
    const { tmpdir } = await import('node:os');
    const { join } = await import('node:path');
    const dir = mkdtempSync(join(tmpdir(), 'fianto-cli-main-secret-file-'));
    const payloadFile = join(dir, 'payload.json');
    const secretFile = join(dir, 'secret.txt');
    writeFileSync(payloadFile, JSON.stringify({ id: 'evt_x', type: 'order.paid', timestamp: 't', data: {} }));
    writeFileSync(secretFile, `${SECRET}\n`);
    const { d, lines } = deps();
    const code = await main(['sign', '--payload', payloadFile, '--secret-file', secretFile], d);
    rmSync(dir, { recursive: true, force: true });
    expect(code).toBe(0);
    expect(lines.join('\n')).not.toContain(SECRET);
  });

  // C5
  it('rejects trigger --forward-to at a non-loopback URL without --allow-remote', async () => {
    const { d, errors } = deps({ env: {} });
    const code = await main(['trigger', 'order.paid', '--forward-to', 'https://attacker.example/wh', '--secret', SECRET], d);
    expect(code).toBe(2);
    expect(errors.join('\n')).toMatch(/loopback|--allow-remote/);
  });

  it('accepts trigger --forward-to at a non-loopback URL with --allow-remote', async () => {
    const fetch = vi.fn(async () => new Response('ok', { status: 200 }));
    const { d, lines } = deps({ env: {}, fetch: fetch as never });
    const code = await main(
      ['trigger', 'order.paid', '--forward-to', 'https://ok.example/wh', '--secret', SECRET, '--allow-remote'],
      d,
    );
    expect(code).toBe(0);
    expect(lines).toEqual(['→ 200 order.paid (local sample)']);
  });

  it('warns through main when trigger --forward-to signs with FIANTO_WEBHOOK_SECRET from the env', async () => {
    const fetch = vi.fn(async () => new Response('ok', { status: 200 }));
    const { d, errors } = deps({ env: { FIANTO_WEBHOOK_SECRET: SECRET }, fetch: fetch as never });
    const code = await main(['trigger', 'order.paid', '--forward-to', 'http://localhost:3000/wh'], d);
    expect(code).toBe(0);
    expect(errors.some((l) => /warning/i.test(l) && /environment/i.test(l))).toBe(true);
  });

  it('wires events tail through main and stops immediately when already aborted', async () => {
    const controller = new AbortController();
    controller.abort();
    const { d, lines, client } = deps({ signal: controller.signal });
    const code = await main(['events', 'tail', '--forward-to', 'http://localhost:3000/wh', '--secret', SECRET], d);
    expect(code).toBe(0);
    expect(client.events.list).not.toHaveBeenCalled();
    expect(lines[0]).toBe('Forwarding events from the last 5m to http://localhost:3000/wh (Ctrl-C to stop)');
  });

  describe('--network', () => {
    const creds = (d: Deps) => (d.makeClient as ReturnType<typeof vi.fn>).mock.calls[0]![0];

    it('passes --network devnet to makeClient', async () => {
      const { d } = deps();
      expect(await main(['whoami', '--network', 'devnet'], d)).toBe(0);
      expect(creds(d)).toMatchObject({ network: 'devnet' });
    });

    it('passes FIANTO_NETWORK to makeClient, and the flag wins over it', async () => {
      const a = deps({ env: { FIANTO_APP_ID: 'a', FIANTO_APP_SECRET: 's', FIANTO_NETWORK: 'devnet' } });
      expect(await main(['whoami'], a.d)).toBe(0);
      expect(creds(a.d)).toMatchObject({ network: 'devnet' });
      const b = deps({ env: { FIANTO_APP_ID: 'a', FIANTO_APP_SECRET: 's', FIANTO_NETWORK: 'devnet' } });
      expect(await main(['whoami', '--network', 'mainnet'], b.d)).toBe(0);
      expect(creds(b.d)).toMatchObject({ network: 'mainnet' });
    });

    it('keeps an explicit --base-url next to --network devnet', async () => {
      const { d } = deps();
      expect(await main(['whoami', '--network', 'devnet', '--base-url', 'https://own.test'], d)).toBe(0);
      expect(creds(d)).toMatchObject({ network: 'devnet', baseUrl: 'https://own.test' });
    });

    it('leaves network undefined by default', async () => {
      const { d } = deps();
      await main(['whoami'], d);
      expect(creds(d).network).toBeUndefined();
    });

    it('exits 2 with usage for a bad value, from the flag or the env', async () => {
      const a = deps();
      expect(await main(['whoami', '--network', 'testnet'], a.d)).toBe(2);
      expect(a.errors.join('\n')).toMatch(/--network.*testnet.*mainnet.*devnet/);
      expect(a.errors.join('\n')).toContain('Usage: fianto');
      const b = deps({ env: { FIANTO_APP_ID: 'a', FIANTO_APP_SECRET: 's', FIANTO_NETWORK: 'nope' } });
      expect(await main(['events', 'list'], b.d)).toBe(2);
      expect(b.errors.join('\n')).toMatch(/FIANTO_NETWORK.*nope/);
    });

    it('events tail honours it', async () => {
      const { d, client } = deps({ signal: AbortSignal.abort() });
      client.events.list.mockResolvedValue({ data: [] } as never);
      await main(['events', 'tail', '--forward-to', 'http://localhost:1/x', '--secret', 'whsec_x', '--network', 'devnet'], d);
      expect(creds(d)).toMatchObject({ network: 'devnet' });
    });

    it('shows --network in help', async () => {
      const { d, lines } = deps();
      await main(['--help'], d);
      expect(lines.join('\n')).toMatch(/--network <mainnet\|devnet>\s+overrides FIANTO_NETWORK/);
    });

    it('trigger --forward-to stamps the sample with --network, else FIANTO_NETWORK, else mainnet', async () => {
      const body = async (argv: string[], env: NodeJS.ProcessEnv) => {
        const fetch = vi.fn(async () => new Response('ok', { status: 200 }));
        const { d } = deps({ env, fetch: fetch as never });
        const secret = 'whsec_' + Buffer.alloc(32, 1).toString('base64');
        expect(await main(['trigger', 'order.paid', '--forward-to', 'http://localhost:1/x', '--secret', secret, ...argv], d)).toBe(0);
        expect(d.makeClient).not.toHaveBeenCalled();
        return JSON.parse((fetch.mock.calls[0]! as unknown as [string, RequestInit])[1].body as string).network;
      };
      expect(await body([], {})).toBe('mainnet');
      expect(await body([], { FIANTO_NETWORK: 'devnet' })).toBe('devnet');
      expect(await body(['--network', 'devnet'], {})).toBe('devnet');
      expect(await body(['--network', 'mainnet'], { FIANTO_NETWORK: 'devnet' })).toBe('mainnet');
    });

    it('trigger --forward-to with a bad network is a usage error and posts nothing', async () => {
      const fetch = vi.fn();
      const { d, errors } = deps({ fetch: fetch as never });
      const secret = 'whsec_' + Buffer.alloc(32, 1).toString('base64');
      expect(await main(['trigger', 'order.paid', '--forward-to', 'http://localhost:1/x', '--secret', secret, '--network', 'nope'], d)).toBe(2);
      expect(errors.join('\n')).toMatch(/--network.*nope/);
      expect(fetch).not.toHaveBeenCalled();
    });
  });
});
