import { Fianto } from '@fianto/sdk';
import { consoleOutput } from './output.js';
import { main } from './main.js';

const controller = new AbortController();
let interrupted = false;
process.on('SIGINT', () => {
  if (interrupted) process.exit(130);
  interrupted = true;
  controller.abort();
});
const code = await main(process.argv.slice(2), {
  output: consoleOutput,
  env: process.env,
  makeClient: (c) => new Fianto({ appId: c.appId, appSecret: c.appSecret, ...(c.baseUrl ? { baseUrl: c.baseUrl } : {}), ...(c.network ? { network: c.network } : {}) }),
  fetch: globalThis.fetch,
  now: Date.now,
  sleep: (ms, signal) => new Promise((resolve) => { const t = setTimeout(resolve, ms); signal?.addEventListener('abort', () => { clearTimeout(t); resolve(); }, { once: true }); }),
  signal: controller.signal,
});
process.exitCode = interrupted ? 130 : code;
