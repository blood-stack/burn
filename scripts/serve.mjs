#!/usr/bin/env node
/**
 * burn-web - serve Burn's web dashboard with live readings on a phone-reachable port.
 *
 * Why: `pns` (serve-web) runs the project's `dev` script, and `burn --serve`
 * binds loopback only, so neither alone yields a URL a phone on mobile data
 * can open. This starts `burn --serve` on a free loopback port, proxies it on
 * 0.0.0.0 while rewriting Host to loopback so Burn's DNS-rebinding guard still
 * passes, prints both URLs, and proves each answers before reporting ready.
 *
 * Usage:
 *   pns                          # in this repo: serve-web auto -> npm run dev -> this
 *   burn-web                     # installed binary, any directory
 *   node scripts/serve.mjs --port 3000 --host 0.0.0.0
 *   burn-web --json
 *
 * Exit codes: 0 ready, 2 usage, 3 runtime failure, 130 interrupted.
 */

import { execFileSync, spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BACKEND_START = 8793;
const BACKEND_WAIT_MS = 25000;
const PROBE_WAIT_MS = 20000;
const LOOPBACK = new Set(['127.0.0.1', 'localhost', '::1']);

const HELP = `burn-web - serve the Burn web dashboard with live readings.

usage: burn-web [--port N] [--host HOST] [--no-tailscale] [--json] [--quiet] [--plain] [-h]

  -p, --port N      first front port to try (default 3000, or SERVE_WEB_PORT/PORT)
  -H, --host HOST   host to bind (default 0.0.0.0, or SERVE_WEB_HOST)
  --no-tailscale    skip the phone link; a loopback --host implies this
  --json            print one machine-readable line and keep serving
  --quiet           print nothing on success
  --plain           plain text without glyphs
  -h, --help        show this help

The dashboard itself runs as \`burn --serve\` behind a loopback proxy, so the
page, its WebAssembly surface and /api/state all come from the same process.

examples:
  burn-web
  pns
  burn-web --port 4317 --json
`;

function fail(message, status = 2) {
  console.error(`burn-web: ${message}`);
  process.exit(status);
}

function parseArgs(argv) {
  const options = {
    port: Number(process.env.SERVE_WEB_PORT ?? process.env.PORT ?? 3000),
    host: process.env.SERVE_WEB_HOST ?? '0.0.0.0',
    tailscale: true,
    json: false,
    quiet: false,
    plain: false,
  };

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];

    if (arg === '-h' || arg === '--help') {
      console.log(HELP);
      process.exit(0);
    } else if (arg === '-p' || arg === '--port') {
      const raw = argv[(index += 1)];
      options.port = Number(raw);

      if (!Number.isInteger(options.port) || options.port < 1 || options.port > 65535) {
        fail(`--port expects an integer 1-65535, got "${raw}"`);
      }
    } else if (arg === '-H' || arg === '--host') {
      options.host = argv[(index += 1)];

      if (!options.host) {
        fail('--host needs a value, such as 127.0.0.1');
      }
    } else if (arg === '--no-tailscale') {
      options.tailscale = false;
    } else if (arg === '--tailscale') {
      options.tailscale = true;
    } else if (arg === '--json') {
      options.json = true;
    } else if (arg === '--quiet') {
      options.quiet = true;
    } else if (arg === '--plain') {
      options.plain = true;
    } else if (arg === 'dev' || arg === 'static') {
      // serve-web may call the project's dev script with a mode word; same live server.
    } else if (arg === '--') {
      fail('burn-web takes no passthrough arguments');
    } else {
      fail(`unknown argument "${arg}"`);
    }
  }

  if (LOOPBACK.has(options.host)) {
    options.tailscale = false;
  }

  return options;
}

function say(options, emoji, text) {
  if (options.quiet || options.json) return;
  console.log(options.plain ? text : `${emoji} ${text}`);
}

function warn(options, text) {
  console.error(options.plain ? `warning: ${text}` : `⚠️ ${text}`);
}

function isPortFree(port, host) {
  return new Promise((resolve) => {
    const probe = net.createServer();

    probe.unref();
    probe.once('error', () => resolve(false));
    probe.listen({ port, host, exclusive: true }, () => probe.close(() => resolve(true)));
  });
}

async function findFreePort(start, host) {
  for (let port = start; port < start + 50 && port <= 65535; port += 1) {
    if (await isPortFree(port, host)) {
      return port;
    }
  }

  return null;
}

function tailnetIPv4() {
  try {
    const output = execFileSync('tailscale', ['ip', '-4'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    });

    return output.split(/\s+/).filter(Boolean)[0] ?? null;
  } catch (error) {
    return null;
  }
}

async function probe(url, timeoutMs) {
  const deadline = Date.now() + timeoutMs;

  while (Date.now() < deadline) {
    try {
      const response = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(2000) });

      return response.status;
    } catch (error) {
      await new Promise((resolve) => setTimeout(resolve, 400));
    }
  }

  return null;
}

function burnBinary() {
  const chosen = process.env.BURN_BIN;
  const local = path.join(REPO, 'build', 'burn');

  if (chosen) return chosen;
  if (existsSync(local)) return local;

  try {
    execFileSync('burn', ['--version'], { stdio: 'ignore' });

    return 'burn';
  } catch (error) {
    fail('burn is not on PATH; run scripts/build --install or set BURN_BIN', 3);
  }

  return 'burn';
}

function startBehind(options, port) {
  const child = spawn(burnBinary(), ['--serve', String(port)], {
    cwd: REPO,
    stdio: ['ignore', 'ignore', 'pipe'],
  });

  child.stderr.on('data', (chunk) => {
    if (options.json || options.quiet) return;
    const text = String(chunk).trim();

    if (text) console.error(text.startsWith('burn:') ? text : `burn: ${text}`);
  });

  child.once('error', (error) => fail(`could not start burn: ${error.message}`, 3));

  return child;
}

function proxyOnce(behindPort, host, port) {
  const proxy = http.createServer((request, response) => {
    const upstream = http.request(
      {
        host: '127.0.0.1',
        port: behindPort,
        method: request.method,
        path: request.url,
        // Burn accepts its own loopback name; the guard blocks foreign Host headers.
        headers: { ...request.headers, host: `127.0.0.1:${behindPort}` },
      },
      (answer) => {
        response.writeHead(answer.statusCode ?? 502, answer.headers);
        answer.pipe(response);
      },
    );

    upstream.once('error', () => {
      if (response.headersSent) return;
      response.writeHead(502, { 'Content-Type': 'text/plain; charset=utf-8' });
      response.end('Burn dashboard backend is not answering');
    });
    request.pipe(upstream);
  });

  return new Promise((resolve, reject) => {
    proxy.once('error', reject);
    proxy.listen({ host, port, exclusive: true }, () => resolve(proxy));
  });
}

async function main(argv) {
  const options = parseArgs(argv);
  const behindPort = await findFreePort(BACKEND_START, '127.0.0.1');

  if (behindPort === null) fail(`no free loopback port in ${BACKEND_START}-${BACKEND_START + 49}`, 3);

  const burn = startBehind(options, behindPort);
  const behindStatus = await probe(`http://127.0.0.1:${behindPort}/api/state`, BACKEND_WAIT_MS);

  if (behindStatus === null) {
    burn.kill('SIGTERM');
    fail(`burn did not answer on 127.0.0.1:${behindPort}`, 3);
  }

  let proxy = null;
  let frontPort = options.port;

  for (let port = options.port; port < options.port + 50 && port <= 65535 && proxy === null; port += 1) {
    if (!(await isPortFree(port, options.host))) continue;

    proxy = await proxyOnce(behindPort, options.host, port).catch(() => null);

    if (proxy !== null) {
      frontPort = port;

      if (port !== options.port) say(options, '🔎', `Port ${options.port} is busy, using ${port}.`);
    }
  }

  if (proxy === null) {
    burn.kill('SIGTERM');
    fail(`no free port in ${options.port}-${options.port + 49} on ${options.host}`, 3);
  }

  const stop = (status) => {
    proxy.close();
    burn.kill('SIGTERM');
    process.exit(status);
  };

  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
    process.once(signal, () => stop(signal === 'SIGINT' ? 130 : 0));
  }

  burn.once('exit', () => stop(3));

  const localUrl = `http://${options.host === '0.0.0.0' ? '127.0.0.1' : options.host}:${frontPort}`;
  const tailnetIp = options.tailscale ? tailnetIPv4() : null;
  const tailnetUrl = tailnetIp ? `http://${tailnetIp}:${frontPort}` : null;

  const localStatus = await probe(`${localUrl}/api/state`, PROBE_WAIT_MS);
  const tailnetStatus = tailnetUrl ? await probe(`${tailnetUrl}/api/state`, PROBE_WAIT_MS) : null;
  const ready = localStatus !== null && (tailnetUrl === null || tailnetStatus !== null);

  if (options.json) {
    console.log(
      JSON.stringify({
        ok: ready,
        url: localUrl,
        tailnetUrl,
        backend: `http://127.0.0.1:${behindPort}`,
        localStatus,
        tailnetStatus,
      }),
    );
  } else {
    say(options, '🌐', `Open ${localUrl}`);

    if (tailnetUrl) {
      say(options, '📱', `Phone (tailnet): ${tailnetUrl}`);
    } else if (options.tailscale) {
      warn(options, 'Tailscale is not connected; no phone URL. Run "tailscale status".');
    } else {
      say(options, '📱', 'Tailnet link off (loopback host or --no-tailscale).');
    }

    if (localStatus === null) warn(options, `local URL did not answer: ${localUrl}/api/state`);
    else say(options, '✅', `Local reached: ${localUrl}/api/state -> HTTP ${localStatus}`);

    if (tailnetUrl && tailnetStatus === null) {
      warn(options, `tailnet URL did not answer: ${tailnetUrl}/api/state`);
    } else if (tailnetUrl) {
      say(options, '✅', `Tailnet reached: ${tailnetUrl}/api/state -> HTTP ${tailnetStatus}`);
    }

    say(options, '🛑', 'Press Ctrl-C to stop.');
  }

  if (!ready) stop(3);
}

await main(process.argv.slice(2));
