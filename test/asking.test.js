import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { createAsking } = require('../app/main/asking.cjs');

function setUp() {
  const asked = [];
  const stopped = [];
  const done = new Map();
  const wait = (who) => (name, _body, onText) => new Promise((resolve) => { asked.push(`${who} ${name}`); done.set(name, () => { onText('hi'); resolve({ ok: true }); }); });
  const online = { ask: (who, ...rest) => wait(who)(...rest), stop() {} };
  const page = (id) => Object.assign(new EventEmitter(), { id, heard: [], gone: false, isDestroyed() { return this.gone; }, send(_channel, i, text) { this.heard.push([i, text]); } });
  const [main, card, old] = [page(1), page(2), page(3)];
  const from = (sender) => new Map([[main, 'page'], [card, 'card']]).get(sender) || null;
  const asking = createAsking({ engine: { ask: wait('mac'), stop: (name) => stopped.push(name) }, online, canRun: () => true, from });
  return { asking, asked, stopped, done, main, card, old };
}

test('a lecture only ever goes to the model on this Mac', async () => {
  const { asking, asked, done, main, card, old } = setUp();
  for (const who of ['gemini', 'openai', 'claude', 'someone', undefined]) {
    assert.deepEqual(await asking.ask(card, 1, who, {}), { ok: false, why: 'other' });
    // A card that has just been closed is no longer known, and still can't.
    assert.deepEqual(await asking.ask(old, 1, who, {}), { ok: false, why: 'other' });
  }
  assert.deepEqual(asked, []);
  const answer = asking.ask(card, 1, 'mac', {});
  const other = asking.ask(main, 2, 'claude', {});
  assert.deepEqual(asked, ['mac 2:1', 'claude 1:2']);
  done.forEach((finish) => finish());
  assert.ok((await answer).ok && (await other).ok);
});

test('two pages can use the same number, and only hear their own answer', async () => {
  const { asking, asked, stopped, done, main, card } = setUp();
  const both = [asking.ask(main, 1, 'mac', {}), asking.ask(card, 1, 'mac', {})];
  assert.deepEqual(asked, ['mac 1:1', 'mac 2:1']);
  asking.stop(card, 1);
  assert.deepEqual(stopped, ['2:1']);
  done.get('1:1')();
  assert.deepEqual([main.heard, card.heard], [[[1, 'hi']], []]);
  done.get('2:1')();
  await Promise.all(both);
  assert.equal(main.listenerCount('destroyed') + card.listenerCount('destroyed'), 0);
});

test('a page that goes away stops its question', () => {
  const { asking, stopped, card } = setUp();
  asking.ask(card, 4, 'mac', {});
  card.gone = true;
  card.emit('destroyed');
  assert.deepEqual(stopped, ['2:4']);
});
