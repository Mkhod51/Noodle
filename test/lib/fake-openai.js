// Stands in for OpenAI's sign-in and its API, so tests need no account. Also runs by itself, to try the app with:
//   node test/lib/fake-openai.js 8123      then start Noodle with NOODLE_CHATGPT=http://127.0.0.1:8123
import crypto from 'node:crypto';
import http from 'node:http';
import { fileURLToPath } from 'node:url';

export async function fakeOpenAI(options = {}, port = 0) {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  const other = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey;
  const fake = { expires: options.expires ?? 3600, renewed: 0, revoked: 0, clients: [], last: null, fail: null, cut: false, reply: options.reply || (() => 'REPLY: abcd') };
  const codes = new Map();
  const good = new Set();
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const idToken = ({ nonce, client }) => {
    const body = `${b64({ alg: 'RS256', kid: 'k1' })}.${b64({ iss: fake.url, aud: client, sub: 'u1', email: 'student@example.com', nonce, exp: Date.now() / 1000 + 600 })}`;
    return `${body}.${crypto.sign('sha256', Buffer.from(body), options.forge ? other : privateKey).toString('base64url')}`;
  };
  const tokens = () => { const t = `t${good.size + 1}`; good.add(t); return { access_token: t, refresh_token: `r${good.size}`, expires_in: fake.expires, scope: options.scope || 'openid email resource.invoke chatgpt.tokens.use.direct' }; };

  const server = http.createServer(async (req, res) => {
    let body = '';
    for await (const chunk of req) body += chunk;
    const url = new URL(req.url, fake.url);
    const send = (status, data) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(data));
    if (url.pathname === '/.well-known/openid-configuration') send(200, { issuer: fake.url, authorization_endpoint: `${fake.url}/authorize`, token_endpoint: `${fake.url}/token`, jwks_uri: `${fake.url}/keys`, revocation_endpoint: `${fake.url}/revoke` });
    else if (url.pathname === '/keys') send(200, { keys: [{ ...publicKey.export({ format: 'jwk' }), kid: 'k1' }] });
    else if (url.pathname === '/authorize') {
      const p = Object.fromEntries(url.searchParams);
      fake.clients.push(p.client_id);
      const back = new URL(p.redirect_uri);
      back.searchParams.set('state', p.state);
      if (options.refuse) back.searchParams.set('error', 'access_denied');
      else {
        const code = crypto.randomUUID();
        codes.set(code, { ...p, client: 'client-1' });
        back.searchParams.set('code', code);
        back.searchParams.set('client_id', 'client-1');
      }
      res.writeHead(302, { location: back.toString() }).end();
    } else if (url.pathname === '/token') {
      const p = new URLSearchParams(body);
      if (p.get('grant_type') === 'refresh_token') { fake.renewed += 1; send(200, tokens()); return; }
      const asked = codes.get(p.get('code'));
      codes.delete(p.get('code'));
      const proof = crypto.createHash('sha256').update(p.get('code_verifier') || '').digest('base64url');
      if (!asked || proof !== asked.code_challenge || p.get('redirect_uri') !== asked.redirect_uri || p.get('client_id') !== asked.client) send(400, { error: 'invalid_grant' });
      else send(200, { ...tokens(), id_token: idToken(asked) });
    } else if (url.pathname === '/revoke') { fake.revoked += 1; send(200, {}); } else if (!good.has((req.headers.authorization || '').slice(7))) send(401, { error: { code: 'invalid_token' } });
    else if (url.pathname === '/v1/models') send(200, { models: [{ slug: 'm-1', display_name: 'Model One', visibility: 'list' }, { slug: 'm-2', visibility: 'hide' }] });
    else if (fake.fail) send(fake.fail[0], { error: { code: fake.fail[1] } });
    else {
      fake.last = JSON.parse(body);
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      const event = (e) => res.write(`event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`);
      const text = await fake.reply(fake.last);
      for (let i = 0; i < text.length; i += 7) event({ type: 'response.output_text.delta', delta: text.slice(i, i + 7) });
      if (!fake.cut) event({ type: 'response.completed', response: {} });
      res.end();
    }
  });
  await new Promise((r) => { server.listen(port, '127.0.0.1', r); });
  fake.url = `http://127.0.0.1:${server.address().port}`;
  // What the student's browser would do.
  fake.browser = (url) => { if (!options.ignore) fetch(url); };
  fake.close = () => { server.closeAllConnections(); server.close(); };
  return fake;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log((await fakeOpenAI({}, Number(process.argv[2]) || 8123)).url);
