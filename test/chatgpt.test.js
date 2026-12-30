import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fakeOpenAI } from './lib/fake-openai.js';

const { createChatGPT } = createRequire(import.meta.url)('../app/main/chatgpt.cjs');
const safeStorage = { isEncryptionAvailable: () => true, encryptString: (s) => Buffer.from(Buffer.from(s).toString('base64')), decryptString: (b) => Buffer.from(b.toString(), 'base64').toString() };

async function setup(options = {}) {
  const fake = await fakeOpenAI(options);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'noodle-'));
  const make = () => createChatGPT({ dir, safeStorage, fetch, openExternal: (url) => { fake.browser(url); }, issuer: fake.url, api: `${fake.url}/v1` });
  return { fake, dir, make, gpt: make() };
}
const question = { model: 'm-1', system: 's', messages: [{ role: 'user', parts: [{ text: 'hi' }, { image: 'QUJD' }] }] };

test('signs in, lists models, asks, and is still signed in after a restart', async (t) => {
  const { fake, dir, make, gpt } = await setup();
  t.after(() => fake.close());
  assert.equal(gpt.status().on, false);
  assert.deepEqual(await gpt.signIn(), { ok: true });
  assert.deepEqual(gpt.status(), { on: true, email: 'student@example.com' });
  assert.deepEqual(await gpt.models(), { ok: true, models: [{ id: 'm-1', name: 'Model One' }] });
  assert.deepEqual(await gpt.ask(question), { ok: true, text: 'REPLY: abcd' });
  assert.deepEqual([fake.last.store, fake.last.stream, fake.last.instructions, 'max_output_tokens' in fake.last], [false, true, 's', false]);
  assert.equal(fake.last.input[0].content[1].type, 'input_image');
  assert.equal(fs.readFileSync(path.join(dir, 'chatgpt-login'), 'utf8').includes('access'), false);
  assert.equal(make().status().on, true);

  // Signing in again uses the name OpenAI gave this copy of Noodle the first time.
  await gpt.signOut();
  assert.equal(gpt.status().on, false);
  assert.equal(fake.revoked, 1);
  await gpt.signIn();
  assert.deepEqual(fake.clients, ['dynamic_agent_client', 'client-1']);
});

test('an old token is renewed once, however many ask at the same time', async (t) => {
  const { fake, gpt } = await setup({ expires: 1 });
  t.after(() => fake.close());
  await gpt.signIn();
  fake.expires = 3600;
  await Promise.all([gpt.models(), gpt.models(), gpt.ask(question)]);
  assert.equal(fake.renewed, 1);
});

test('says what is wrong in a way Noodle can explain', async (t) => {
  const { fake, gpt } = await setup();
  t.after(() => fake.close());
  assert.equal((await gpt.ask(question)).why, 'signin');
  await gpt.signIn();
  for (const [status, code, why] of [[429, 'subscription_sharing_usage_limit_exceeded', 'limit'], [403, 'subscription_sharing_user_not_eligible', 'plan'], [503, 'subscription_sharing_usage_unavailable', 'busy'], [404, 'model_not_found', 'model']]) {
    fake.fail = [status, code];
    assert.deepEqual(await gpt.ask(question), { ok: false, why }, code);
  }
  fake.fail = null;
  fake.cut = true;
  assert.equal((await gpt.ask(question)).ok, false);
});

test('a refused or forged sign-in is not believed', async (t) => {
  for (const [options, why] of [[{ refuse: true }, 'stopped'], [{ forge: true }, 'other'], [{ scope: 'openid' }, 'allow']]) {
    const { fake, gpt } = await setup(options);
    t.after(() => fake.close());
    assert.deepEqual([await gpt.signIn(), gpt.status().on], [{ ok: false, why }, false]);
  }
});

test('a sign-in can be cancelled', async (t) => {
  const { fake, gpt } = await setup({ ignore: true });
  t.after(() => fake.close());
  const going = gpt.signIn();
  setTimeout(() => gpt.cancel(), 100);
  assert.deepEqual(await going, { ok: false, why: 'stopped' });
});
