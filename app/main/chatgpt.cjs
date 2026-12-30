// Uses the student's own ChatGPT plan to set up modules, through OpenAI's Sign in with ChatGPT.
// The student signs in and agrees in their browser. Noodle never sees a password, and keeps what it is
// given encrypted, beside the API keys. Written from OpenAI's guide:
// https://developers.openai.com/siwc/token-sharing-open-source
const crypto = require('node:crypto');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { readEvents } = require('./events.cjs');
const openai = require('./connectors/openai.cjs');

const ISSUER = 'https://auth.openai.com';
const API = 'https://api.openai.com/v1';
const USE_PLAN = 'chatgpt.tokens.use.direct';
const SCOPES = `openid profile email offline_access resource.invoke ${USE_PLAN}`;
const NEW_APP = 'dynamic_agent_client';
const WAIT = 10 * 60 * 1000;
const QUIET = 4 * 60 * 1000;
// Any of these means the sign-in itself is over. A network problem never does.
const OVER = new Set(['invalid_grant', 'invalid_refresh_token', 'token_expired', 'refresh_token_expired', 'refresh_token_invalidated', 'refresh_token_reused']);

const random = () => crypto.randomBytes(32).toString('base64url');
const json = (text) => { try { return JSON.parse(text); } catch { return {}; } };

class Problem extends Error {
  constructor(why) { super(why); this.why = why; }
}

function whyNot(status, text) {
  const { error, detail } = json(text);
  const code = `${error?.code || (typeof error === 'string' ? error : '') || detail?.code || ''}`;
  if (/usage_limit_exceeded/.test(code)) return 'limit';
  if (/not_eligible/.test(code)) return 'plan';
  if (/usage_unavailable|user_unavailable/.test(code)) return 'busy';
  if (/model_not_found/.test(code)) return 'model';
  if (/scope_not_authorized|authorization_context/.test(code)) return 'allow';
  if (status === 401) return 'signin';
  if (status === 403) return 'plan';
  if (status === 429) return 'limit';
  return status >= 500 ? 'busy' : 'other';
}

function createChatGPT({ dir, safeStorage, fetch, openExternal, issuer = ISSUER, api = API, wait = WAIT, quiet = QUIET }) {
  const file = path.join(dir, 'chatgpt-login');
  const hostFile = path.join(dir, 'chatgpt-host');
  let current = null;
  let renewing = null;
  let pending = null;
  let running = null;
  let setup = null;

  function saved() {
    if (current) return current;
    try { current = JSON.parse(safeStorage.decryptString(fs.readFileSync(file))); } catch { current = {}; }
    return current;
  }
  function keep(login) {
    current = login;
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(`${file}.tmp`, safeStorage.encryptString(JSON.stringify(login)), { mode: 0o600 });
    fs.renameSync(`${file}.tmp`, file);
  }
  // A made-up name for this copy of Noodle, so its owner can tell their computers apart in ChatGPT's settings.
  function host() {
    try { return fs.readFileSync(hostFile, 'utf8'); } catch {
      const id = crypto.randomUUID();
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(hostFile, id, { mode: 0o600 });
      return id;
    }
  }

  const reach = async (url, options) => { try { return await fetch(url, options); } catch (e) { throw new Problem(e?.name === 'AbortError' ? 'stopped' : 'offline'); } };

  async function config() {
    if (setup) return setup;
    const res = await reach(`${issuer}/.well-known/openid-configuration`);
    const got = json(await res.text());
    const same = (url) => { try { return new URL(url).origin === new URL(issuer).origin; } catch { return false; } };
    if (!res.ok || got.issuer !== issuer || ![got.authorization_endpoint, got.token_endpoint, got.jwks_uri].every(same)) throw new Problem('busy');
    setup = got;
    return got;
  }

  async function token(fields) {
    const { token_endpoint: url } = await config();
    const res = await reach(url, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(fields).toString() });
    const text = await res.text();
    const got = json(text);
    if (!res.ok) {
      const code = typeof got.error === 'string' ? got.error : got.error?.code;
      throw new Problem(OVER.has(code) ? 'signin' : res.status >= 500 ? 'busy' : 'other');
    }
    if (!got.access_token) throw new Problem('other');
    return got;
  }

  // Checks that OpenAI really signed this, for this app and this sign-in, before believing who it says is signed in.
  async function identity(idToken, clientId, nonce) {
    const [head, body, mark] = String(idToken).split('.');
    const read = (part) => json(Buffer.from(part || '', 'base64url').toString());
    const { kid, alg } = read(head);
    const said = read(body);
    const { jwks_uri: url } = await config();
    const { keys = [] } = json(await (await reach(url)).text());
    const jwk = keys.find((k) => k.kid === kid);
    const HOW = { RS256: {}, ES256: { dsaEncoding: 'ieee-p1363' } };
    const good = jwk && Object.hasOwn(HOW, alg) && crypto.verify('sha256', Buffer.from(`${head}.${body}`), { key: crypto.createPublicKey({ key: jwk, format: 'jwk' }), ...HOW[alg] }, Buffer.from(mark || '', 'base64url'));
    if (!good || said.iss !== issuer || ![said.aud].flat().includes(clientId) || said.exp * 1000 < Date.now() - 60000 || said.nonce !== nonce || !said.sub) throw new Problem('other');
    return { sub: said.sub, email: typeof said.email === 'string' ? said.email : '' };
  }

  // Waits for the browser to come back with the answer. Only this computer can reach it.
  function listen(state) {
    let finish;
    const answer = new Promise((resolve, reject) => { finish = { resolve, reject }; });
    answer.catch(() => {});
    const server = http.createServer((req, res) => {
      const url = new URL(req.url, 'http://127.0.0.1');
      if (url.pathname !== '/auth/callback' || url.searchParams.get('state') !== state) { res.writeHead(404).end(); return; }
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', connection: 'close' });
      res.end('<!doctype html><meta charset="utf-8"><title>Noodle</title><body style="font:17px system-ui;max-width:28rem;margin:20vh auto;padding:0 24px"><h1 style="font-size:24px">Back to Noodle</h1><p>You can close this tab.</p>');
      if (url.searchParams.get('error')) finish.reject(new Problem('stopped'));
      else finish.resolve({ code: url.searchParams.get('code'), clientId: url.searchParams.get('client_id') });
    });
    return new Promise((resolve, reject) => {
      server.on('error', () => reject(new Problem('other')));
      server.listen(0, '127.0.0.1', () => resolve({ answer, stop: () => finish.reject(new Problem('stopped')), close: () => server.close(), redirect: `http://127.0.0.1:${server.address().port}/auth/callback` }));
    });
  }

  async function signIn() {
    if (!safeStorage.isEncryptionAvailable()) return { ok: false, why: 'lock' };
    pending?.stop();
    let door = null;
    let timer = null;
    try {
      const { authorization_endpoint: page } = await config();
      const [state, nonce, verifier] = [random(), random(), random()];
      door = await listen(state);
      pending = door;
      const { clientId: known, email } = saved();
      const url = new URL(page);
      const ask = {
        client_id: known || NEW_APP, response_type: 'code', redirect_uri: door.redirect, scope: SCOPES, resource: api, state, nonce,
        code_challenge_method: 'S256', code_challenge: crypto.createHash('sha256').update(verifier).digest('base64url'), ext_agent_host_id: host(),
        ...(known ? {} : { agent_name_hint: 'Noodle' }), ...(known && email ? { login_hint: email } : {}),
      };
      for (const [k, v] of Object.entries(ask)) url.searchParams.set(k, v);
      timer = setTimeout(door.stop, wait);
      await openExternal(url.toString());
      const back = await door.answer;
      const clientId = back.clientId || known;
      if (!back.code || !clientId || clientId === NEW_APP || (known && clientId !== known)) throw new Problem('other');
      // Kept before the code is used, so trying again doesn't register Noodle a second time.
      keep({ ...saved(), clientId });
      const got = await token({ grant_type: 'authorization_code', client_id: clientId, code: back.code, code_verifier: verifier, redirect_uri: door.redirect, resource: api });
      const who = await identity(got.id_token, clientId, nonce);
      if (!String(got.scope || '').split(' ').includes(USE_PLAN)) { keep({ clientId, ...who }); return { ok: false, why: 'allow' }; }
      keep({ clientId, ...who, access: got.access_token, refresh: got.refresh_token, until: Date.now() + (got.expires_in || 3600) * 1000 });
      return { ok: true };
    } catch (e) {
      return { ok: false, why: e.why || 'other' };
    } finally {
      clearTimeout(timer);
      door?.close();
      if (pending === door) pending = null;
    }
  }

  // Each refresh token works once, so only one renewal happens at a time.
  async function access(again = false) {
    const login = saved();
    if (!login.access) throw new Problem('signin');
    if (!again && login.until > Date.now() + 60000) return login.access;
    renewing ||= (async () => {
      try {
        if (!login.refresh) throw new Problem('signin');
        const got = await token({ grant_type: 'refresh_token', client_id: login.clientId, refresh_token: login.refresh, resource: api });
        keep({ ...login, access: got.access_token, refresh: got.refresh_token || login.refresh, until: Date.now() + (got.expires_in || 3600) * 1000 });
        return got.access_token;
      } catch (e) {
        if (e.why === 'signin') keep({ clientId: login.clientId, sub: login.sub, email: login.email });
        throw e;
      } finally { renewing = null; }
    })();
    return renewing;
  }

  async function call(url, options = {}) {
    for (const again of [false, true]) {
      const res = await reach(`${api}${url}`, { ...options, headers: { ...options.headers, authorization: `Bearer ${await access(again)}` } });
      if (res.status !== 401 || again) return res;
    }
    return null;
  }

  return {
    status: () => ({ on: !!saved().access, email: saved().email || '' }),
    signIn,
    cancel: () => pending?.stop(),
    // Takes the sign-in off this computer, and tells OpenAI when it can.
    async signOut() {
      const { refresh, clientId } = saved();
      keep({ clientId });
      try {
        const { revocation_endpoint: url } = await config();
        if (refresh && url && new URL(url).origin === new URL(issuer).origin) await fetch(url, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ token: refresh, token_type_hint: 'refresh_token', client_id: clientId }).toString() });
      } catch { /* It is gone from here either way. */ }
      return { ok: true };
    },
    async models() {
      try {
        const res = await call('/models');
        const text = await res.text();
        if (!res.ok) return { ok: false, why: whyNot(res.status, text) };
        const list = (json(text).models || []).filter((m) => m.visibility === 'list' && m.slug).map((m) => ({ id: m.slug, name: m.display_name || m.slug }));
        return list.length ? { ok: true, models: list } : { ok: false, why: 'model' };
      } catch (e) { return { ok: false, why: e.why || 'other' }; }
    },
    // One question and its whole answer. `onText` hears how long it is so far.
    async ask({ model, system, messages }, onText = () => {}) {
      if (running) return { ok: false, why: 'busy' };
      const stop = new AbortController();
      running = stop;
      let slow = false;
      let timer = null;
      const alive = () => { clearTimeout(timer); timer = setTimeout(() => { slow = true; stop.abort(); }, quiet); };
      try {
        alive();
        // The same shape as with a key, less what a plan doesn't take.
        const { input } = openai.ask({ system, messages }).body;
        const res = await call('/responses', { method: 'POST', headers: { 'content-type': 'application/json' }, signal: stop.signal, body: JSON.stringify({ model, instructions: system, input, store: false, stream: true }) });
        if (!res.ok) return { ok: false, why: whyNot(res.status, await res.text()) };
        const decoder = new TextDecoder();
        let rest = '';
        let text = '';
        let end = null;
        for await (const chunk of res.body) {
          alive();
          const read = readEvents(rest + decoder.decode(chunk, { stream: true }));
          rest = read.rest;
          for (const event of read.events) {
            const got = openai.read(event);
            if (got.text) { text += got.text; onText(text.length); }
            if (got.end && !end) end = event.type === 'response.failed' && /subscription_sharing/.test(event.response?.error?.code || '') ? whyNot(0, JSON.stringify({ error: event.response.error })) : got.end;
          }
        }
        return end === 'ok' ? { ok: true, text } : { ok: false, why: end || 'cut' };
      } catch (e) {
        return { ok: false, why: slow ? 'busy' : stop.signal.aborted ? 'stopped' : e.why || 'offline' };
      } finally {
        clearTimeout(timer);
        running = null;
      }
    },
    stop: () => running?.abort(),
  };
}

module.exports = { createChatGPT };
