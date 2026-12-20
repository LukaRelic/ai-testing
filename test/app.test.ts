import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import { connect, type AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
import { createApp } from '../src/app.ts';

const server = createApp();
let baseUrl = '';

before(async () => {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

after(() => {
  server.close();
});

/**
 * Sends a raw HTTP request and returns everything the server wrote. fetch()
 * discards HEAD bodies itself, so it cannot prove the server sent none.
 */
async function rawRequest(method: string, path: string): Promise<string> {
  const { port } = server.address() as AddressInfo;
  const socket = connect(port, '127.0.0.1');
  socket.write(
    `${method} ${path} HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\n\r\n`,
  );
  const chunks: Buffer[] = [];
  for await (const chunk of socket) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks).toString('utf8');
}

for (const path of ['/health', '/time', '/version']) {
  test(`HEAD ${path} returns 200 with no body`, async () => {
    const res = await fetch(`${baseUrl}${path}`, { method: 'HEAD' });
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('content-type'), 'application/json');

    const raw = await rawRequest('HEAD', path);
    assert.match(raw, /^HTTP\/1\.1 200 /);
    const [, body] = raw.split('\r\n\r\n', 2);
    assert.equal(body, '');
  });

  test(`DELETE ${path} returns 405 with Allow: GET, HEAD`, async () => {
    const res = await fetch(`${baseUrl}${path}`, { method: 'DELETE' });
    assert.equal(res.status, 405);
    assert.equal(res.headers.get('allow'), 'GET, HEAD');
    await res.body?.cancel();
  });
}

test('GET /health reports ok', async () => {
  const res = await fetch(`${baseUrl}/health?verbose=1`);
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { status: 'ok' });
});

test('GET /time reports the current time in UTC', async () => {
  const before = Date.now();
  const res = await fetch(`${baseUrl}/time`);
  const body = await res.json() as { time: string };
  const after = Date.now();
  const time = new Date(body.time);

  assert.equal(res.status, 200);
  assert.equal(res.headers.get('content-type'), 'application/json');
  assert.equal(time.toISOString(), body.time);
  assert.ok(time.getTime() >= before && time.getTime() <= after);
});

test('other methods on /health are rejected', async () => {
  const res = await fetch(`${baseUrl}/health`, { method: 'POST' });
  assert.equal(res.status, 405);
  assert.equal(res.headers.get('allow'), 'GET, HEAD');
  await res.body?.cancel();
});

test('other methods on /time are rejected', async () => {
  const res = await fetch(`${baseUrl}/time`, { method: 'POST' });
  assert.equal(res.status, 405);
  assert.equal(res.headers.get('allow'), 'GET, HEAD');
  await res.body?.cancel();
});

test('GET /version reports the package.json version', async () => {
  const { version } = JSON.parse(
    readFileSync(new URL('../package.json', import.meta.url), 'utf8'),
  ) as { version: string };
  const res = await fetch(`${baseUrl}/version`);
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { version });
});

test('other methods on /version are rejected', async () => {
  const res = await fetch(`${baseUrl}/version`, { method: 'POST' });
  assert.equal(res.status, 405);
  assert.equal(res.headers.get('allow'), 'GET, HEAD');
  await res.body?.cancel();
});

test('unknown paths return 404', async () => {
  const res = await fetch(`${baseUrl}/missing`);
  assert.equal(res.status, 404);
  assert.deepEqual(await res.json(), { error: 'Not found' });
});
