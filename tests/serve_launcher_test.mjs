#!/usr/bin/env node
/**
 * Serve launcher tests: help, usage errors, plain output and a live JSON run.
 *
 * Run: node tests/serve_launcher_test.mjs
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SCRIPT = path.join(REPO, 'scripts', 'serve.mjs');
const GLYPHS = /[🌐📱✅⚠️🔎🛑❌•]/u;

function run(args, timeoutMs = 20000) {
  return new Promise((resolve) => {
    execFile('node', [SCRIPT, ...args], { cwd: REPO, timeout: timeoutMs }, (error, stdout, stderr) => {
      resolve({ code: error ? (error.code ?? error.signal) : 0, stdout, stderr });
    });
  });
}

/// Start the launcher, collect output until `marker` appears, then stop it.
function runUntil(args, marker) {
  return new Promise((resolve, reject) => {
    const child = spawn('node', [SCRIPT, ...args], { cwd: REPO });
    let stdout = '';
    let stderr = '';

    child.stdout.on('data', (chunk) => {
      stdout += chunk;

      if (stdout.includes(marker)) {
        child.kill('SIGINT');
      }
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk;
    });
    child.once('error', reject);
    child.once('exit', () => resolve({ stdout, stderr }));
  });
}

test('help exits 0 and names the typed command', async () => {
  const result = await run(['--help']);

  assert.equal(result.code, 0);
  assert.match(result.stdout, /usage: burn-web/);
});

test('unknown flag exits 2 and names it', async () => {
  const result = await run(['--nope']);

  assert.equal(result.code, 2);
  assert.match(result.stderr, /unknown argument "--nope"/);
});

test('bad port exits 2', async () => {
  const result = await run(['--port', 'zero']);

  assert.equal(result.code, 2);
  assert.match(result.stderr, /--port expects an integer 1-65535/);
});

test('--plain has no glyphs and reaches the live reading', async () => {
  const result = await runUntil(['--plain', '--no-tailscale', '--port', '3456'], 'Local reached');

  assert.ok(!GLYPHS.test(result.stdout), `plain output had a glyph: ${result.stdout}`);
  assert.match(result.stdout, /Open http:\/\/127\.0\.0\.1:3456/);
  assert.match(result.stdout, /HTTP 200/);
});

test('--json prints one parseable payload with both statuses', async () => {
  const result = await runUntil(['--json', '--no-tailscale', '--port', '3457'], '\n');
  const payload = JSON.parse(result.stdout.trim().split('\n')[0]);

  assert.equal(payload.ok, true);
  assert.equal(payload.url, 'http://127.0.0.1:3457');
  assert.equal(payload.localStatus, 200);
});
