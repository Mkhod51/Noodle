// The Noodle side of the Claude connection. Claude uses Noodle, never the other way round: the extension in
// app/addon runs inside the Claude desktop app and talks to a socket only this user can open.
// Noodle never sees a Claude account, and sends nothing to anyone itself.
const fs = require('node:fs');
const net = require('node:net');
const path = require('node:path');
const zlib = require('node:zlib');

const MOST = 4 * 1024 * 1024;

// A plain zip with nothing squeezed, which is all an .mcpb file is.
function zip(files) {
  const parts = [];
  const list = [];
  let at = 0;
  for (const [name, data] of files) {
    const title = Buffer.from(name);
    const head = Buffer.alloc(30);
    head.writeUInt32LE(0x04034b50, 0);
    head.writeUInt16LE(20, 4);
    head.writeUInt16LE(0x0800, 6);
    head.writeUInt16LE(0x5c21, 12);
    head.writeUInt32LE(zlib.crc32(data), 14);
    head.writeUInt32LE(data.length, 18);
    head.writeUInt32LE(data.length, 22);
    head.writeUInt16LE(title.length, 26);
    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50, 0);
    entry.writeUInt16LE(20, 4);
    head.copy(entry, 6, 4, 30);
    entry.writeUInt32LE(at, 42);
    parts.push(head, title, data);
    list.push(entry, title);
    at += 30 + title.length + data.length;
  }
  const size = list.reduce((n, b) => n + b.length, 0);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(size, 12);
  end.writeUInt32LE(at, 16);
  return Buffer.concat([...parts, ...list, end]);
}

// The extension, made on the spot so it knows where this copy of Noodle keeps its socket.
function makeAddon({ addon, socket, app, version, icon }) {
  const manifest = {
    manifest_version: '0.3',
    name: 'noodle',
    display_name: 'Noodle',
    version,
    description: 'Sets up your modules in Noodle: topics, practice questions and quizzes from the files you downloaded.',
    author: { name: 'Noodle' },
    icon: 'icon.png',
    server: { type: 'node', entry_point: 'server.cjs', mcp_config: { command: 'node', args: ['${__dirname}/server.cjs', socket, app] } },
    tools: [
      { name: 'list_modules', description: 'List your modules' },
      { name: 'next_part', description: 'Get the next part of setting one up' },
      { name: 'save_part', description: 'Save that part in Noodle' },
      { name: 'look_at_page', description: 'Look at a page of a file in the module' },
      { name: 'add_downloads', description: 'Add files you just downloaded to a module' },
    ],
    compatibility: { platforms: ['darwin'] },
  };
  return zip([['manifest.json', Buffer.from(JSON.stringify(manifest, null, 2))], ['server.cjs', fs.readFileSync(path.join(addon, 'server.cjs'))], ['icon.png', fs.readFileSync(icon)]]);
}

// `answer(name, args)` gives { content, isError? } from Noodle's page.
function createClaude({ socket, answer }) {
  let server = null;
  const open = new Set();
  return {
    on: () => !!server,
    start() {
      if (server) return;
      fs.rmSync(socket, { force: true });
      server = net.createServer((c) => {
        open.add(c);
        c.on('close', () => open.delete(c));
        c.on('error', () => {});
        c.setEncoding('utf8');
        let got = '';
        let asked = false;
        c.on('data', async (d) => {
          got += d;
          if (got.length > MOST) { c.destroy(); return; }
          if (asked || !got.includes('\n')) return;
          asked = true;
          let result;
          try {
            const { name, args } = JSON.parse(got.slice(0, got.indexOf('\n')));
            result = await answer(name, args || {});
          } catch (e) { result = { isError: true, content: [{ type: 'text', text: e.message }] }; }
          if (!c.destroyed) c.end(JSON.stringify(result));
        });
      });
      server.on('error', () => { server = null; });
      // Only this user may open it.
      const before = process.umask(0o177);
      try { server.listen(socket); } finally { process.umask(before); }
    },
    stop() {
      for (const c of open) c.destroy();
      server?.close();
      server = null;
      fs.rmSync(socket, { force: true });
    },
  };
}

module.exports = { createClaude, makeAddon, zip };
