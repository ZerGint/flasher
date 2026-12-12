// The counter must describe an installation correctly and must never break the page.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';

const sent = [];
globalThis.location = { hostname: 'zergint.github.io', pathname: '/flasher/index.html' };
globalThis.document = { title: 'Title', referrer: '' };
Object.defineProperty(globalThis, 'navigator', { value: { sendBeacon: (url) => sent.push(new URL(url)) }, configurable: true });
const stats = await import('../assets/stats.js');
const answer = (status, body) => async () => new Response(body, { status });

test('a visit of index.html is a visit of the main page', () => {
  sent.length = 0;
  stats.countVisit();
  assert.equal(sent.length, 1);
  assert.equal(sent[0].searchParams.get('p'), stats.VISITS);
});

test('an installation is counted in the total and in detail', () => {
  sent.length = 0;
  stats.countFlash('es3c40p', '1.3.10', 'RU', 'update');
  assert.deepEqual(sent.map((url) => url.searchParams.get('p')), ['flash', 'flash/es3c40p/1.3.10/RU/update']);
  assert.ok(sent.every((url) => url.searchParams.get('e') === 'true' && url.searchParams.get('ns') === 'true'));
});

test('a blocked beacon does not throw', () => {
  const { sendBeacon } = navigator;
  navigator.sendBeacon = () => { throw new Error('blocked'); };
  stats.countFlash('es3c40p', '1.3.10', 'RU', 'update');
  navigator.sendBeacon = sendBeacon;
});

test('counts are read, and a failure is null', async () => {
  assert.equal(await stats.readCount('flash', answer(200, '{"count":"1 234"}')), '1 234');
  assert.equal(await stats.readCount('flash', answer(404, '{"count":"0"}')), '0');
  assert.equal(await stats.readCount('flash', answer(403, '{"error":"off"}')), null);
  assert.equal(await stats.readCount('flash', answer(200, '<html>')), null);
  assert.equal(await stats.readCount('flash', async () => { throw new Error('offline'); }), null);
});

test('every page may reach the counter and nothing else outside', async () => {
  const root = new URL('../', import.meta.url);
  for (const name of (await readdir(root)).filter((file) => file.endsWith('.html'))) {
    const html = await readFile(new URL(name, root), 'utf8');
    assert.ok(html.includes(`content="default-src 'self'; connect-src 'self' https://zergint.goatcounter.com"`), name);
  }
});
