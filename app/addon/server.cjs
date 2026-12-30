// Runs inside the Claude desktop app, as an extension. It has no knowledge of its own: it passes what Claude
// asks on to Noodle over a private socket, and opens Noodle if it isn't open. No packages, so there is nothing to install.
'use strict';
const net = require('node:net');
const readline = require('node:readline');
const { spawn } = require('node:child_process');

const [socket, app] = process.argv.slice(2);

const module_ = { type: 'string', description: 'The module code, exactly as list_modules gives it' };
const TOOLS = [
  { name: 'list_modules', description: 'List the student’s modules in Noodle and how far each has been set up. Start here.', inputSchema: { type: 'object', properties: {} }, annotations: { readOnlyHint: true, title: 'List modules' } },
  { name: 'next_part', description: 'Get the next part of setting up a module: the instructions, and the text of the course files it is about. Follow the instructions exactly, then call save_part. Repeat until it says everything is done.', inputSchema: { type: 'object', properties: { module: module_ }, required: ['module'] }, annotations: { readOnlyHint: true, title: 'Get the next part' } },
  { name: 'save_part', description: 'Send Noodle the reply for the part next_part gave you, in the form its instructions describe, from the REPLY line to the END line. Noodle checks it. If it lists problems, fix them and send the whole reply again.', inputSchema: { type: 'object', properties: { module: module_, reply: { type: 'string', description: 'The whole reply as plain text, starting with REPLY: and ending with END' } }, required: ['module', 'reply'] }, annotations: { readOnlyHint: false, destructiveHint: false, title: 'Save a part' } },
  { name: 'look_at_page', description: 'See a page of a course file as a picture. Use it when a formula is jumbled, a figure matters, or a page has no text.', inputSchema: { type: 'object', properties: { module: module_, file: { type: 'string', description: 'The file name as shown in the part' }, page: { type: 'integer', minimum: 1 } }, required: ['module', 'file', 'page'] }, annotations: { readOnlyHint: true, title: 'Look at a page' } },
  { name: 'add_downloads', description: 'Copy course files that were downloaded in the last day from the student’s Downloads folder into a module. Use it after downloading them in the browser. Only PDFs, zips and folders of them are taken, and the originals stay where they are.', inputSchema: { type: 'object', properties: { module: module_, files: { type: 'array', items: { type: 'string' }, minItems: 1, description: 'The names of the files as they are in Downloads' } }, required: ['module', 'files'] }, annotations: { readOnlyHint: false, destructiveHint: false, title: 'Add downloaded files' } },
];
const INSTRUCTIONS = 'Noodle is the student’s study app. To set up a module, call list_modules, then next_part, do what it says, and call save_part. Keep going, part after part, without asking whether to continue, until next_part says everything is done. If you have to stop early, tell the student they can say "carry on setting up" later: everything saved so far is kept.';
const VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];

const send = (message) => process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', ...message })}\n`);
const sleep = (ms) => new Promise((r) => { setTimeout(r, ms); });

function once(name, args) {
  return new Promise((resolve, reject) => {
    let got = '';
    const c = net.connect(socket);
    c.setEncoding('utf8');
    c.on('connect', () => c.write(`${JSON.stringify({ name, args })}\n`));
    c.on('data', (d) => { got += d; });
    c.on('error', reject);
    c.on('end', () => { try { resolve(JSON.parse(got)); } catch { reject(new Error('Noodle closed before it answered.')); } });
  });
}

const closed = (e) => ['ENOENT', 'ECONNREFUSED'].includes(e.code);

async function ask(name, args) {
  try { return await once(name, args); } catch (e) { if (!closed(e)) throw e; }
  if (process.platform === 'darwin') spawn('/usr/bin/open', ['-g', app], { stdio: 'ignore' }).on('error', () => {});
  for (let i = 0; i < 40; i += 1) {
    await sleep(500);
    try { return await once(name, args); } catch (e) { if (!closed(e)) throw e; }
  }
  throw new Error('Noodle isn’t open. Ask the student to open Noodle, check that Claude is turned on under "Set up with AI", and try again.');
}

async function handle({ id, method, params = {} }) {
  // Notifications have no id and want no answer.
  if (id === undefined) return;
  if (method === 'initialize') send({ id, result: { protocolVersion: VERSIONS.includes(params.protocolVersion) ? params.protocolVersion : VERSIONS[0], capabilities: { tools: {} }, serverInfo: { name: 'noodle', version: '1.0.0' }, instructions: INSTRUCTIONS } });
  else if (method === 'ping') send({ id, result: {} });
  else if (method === 'tools/list') send({ id, result: { tools: TOOLS } });
  else if (method === 'tools/call') {
    if (!TOOLS.some((t) => t.name === params.name)) { send({ id, error: { code: -32602, message: `There is no tool called ${params.name}` } }); return; }
    try { send({ id, result: await ask(params.name, params.arguments || {}) }); } catch (e) { send({ id, result: { isError: true, content: [{ type: 'text', text: e.message }] } }); }
  } else send({ id, error: { code: -32601, message: 'Not supported' } });
}

readline.createInterface({ input: process.stdin }).on('line', (line) => {
  let message;
  try { message = JSON.parse(line); } catch { return; }
  handle(message);
}).on('close', () => process.exit(0));
