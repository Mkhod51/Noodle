import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const { createClaude, makeAddon } = createRequire(import.meta.url)('../app/main/claude.cjs');
const addon = fileURLToPath(new URL('../app/addon', import.meta.url));
const socket = () => path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'n-')), 'c.sock');

// Talks to the add-on the way the Claude app does.
function connect(at) {
  const child = spawn(process.execPath, [path.join(addon, 'server.cjs'), at, '/nowhere/Noodle.app']);
  const waiting = new Map();
  createInterface({ input: child.stdout }).on('line', (l) => { const m = JSON.parse(l); waiting.get(m.id)(m); });
  let id = 0;
  return {
    child,
    ask: (method, params) => new Promise((resolve) => { id += 1; waiting.set(id, resolve); child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`); }),
  };
}

test('Claude reaches Noodle through the add-on', async () => {
  const at = socket();
  const seen = [];
  const claude = createClaude({ socket: at, answer: async (name, args) => { seen.push([name, args]); if (args.module === 'BAD') throw new Error('No such module'); return { content: [{ type: 'text', text: 'é'.repeat(100000) }] }; } });
  claude.start();
  const c = connect(at);
  const hello = await c.ask('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'x', version: '1' } });
  assert.equal(hello.result.protocolVersion, '2025-06-18');
  const { result } = await c.ask('tools/list');
  assert.deepEqual(result.tools.map((t) => t.name), ['list_modules', 'next_part', 'save_part', 'look_at_page', 'add_downloads']);
  const got = await c.ask('tools/call', { name: 'save_part', arguments: { module: 'M1', reply: 'REPLY: $\\frac{1}{2}$\nEND' } });
  assert.equal(got.result.content[0].text.length, 100000);
  assert.deepEqual(seen[0], ['save_part', { module: 'M1', reply: 'REPLY: $\\frac{1}{2}$\nEND' }]);
  assert.ok((await c.ask('tools/call', { name: 'next_part', arguments: { module: 'BAD' } })).result.isError);
  assert.ok((await c.ask('tools/call', { name: 'rm', arguments: {} })).error);
  if (process.platform !== 'win32') assert.equal(fs.statSync(at).mode & 0o077, 0, 'nobody else on the Mac can open it');

  // Noodle was closed, and is opened again while Claude waits.
  claude.stop();
  assert.equal(claude.on(), false);
  const late = c.ask('tools/call', { name: 'list_modules' });
  setTimeout(() => claude.start(), 300);
  assert.ok(!(await late).result.isError);
  claude.stop();
  c.child.kill();
});

test('the add-on is a zip Claude can install', () => {
  const zip = makeAddon({ addon, socket: '/a b/c.sock', app: '/Applications/Noodle.app', version: '2.0.0', icon: path.join(addon, 'icon.png') });
  const text = zip.toString('latin1');
  assert.equal(zip.readUInt32LE(0), 0x04034b50);
  for (const name of ['manifest.json', 'server.cjs', 'icon.png']) assert.ok(text.includes(name));
  const manifest = JSON.parse(text.slice(text.indexOf('{'), text.indexOf('PK', 4)));
  assert.deepEqual(manifest.server.mcp_config.args.slice(1), ['/a b/c.sock', '/Applications/Noodle.app']);
});
