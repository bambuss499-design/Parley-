import test from 'node:test';
import assert from 'node:assert/strict';
import worker, { RelayRoom, MAX_FRAME_BYTES, READY, announceReady } from '../src.mjs';

const room = 'a'.repeat(64), device = 'b'.repeat(32);
function request(path, headers = {}) { return new Request(`https://relay.example${path}`, { headers }); }

test('validates routes, upgrade and device identity before forwarding', async () => {
  let dispatched = false;
  const env = { ROOMS: { idFromName: name => name, get: id => ({ fetch: () => { dispatched = id; return new Response('ok'); } }) } };
  assert.equal((await worker.fetch(request('/v1/rooms/bad'), env)).status, 404);
  assert.equal((await worker.fetch(request(`/v1/rooms/${room}`), env)).status, 426);
  assert.equal((await worker.fetch(request(`/v1/rooms/${room}`, { Upgrade: 'websocket' }), env)).status, 400);
  assert.equal((await worker.fetch(request(`/v1/rooms/${room}`, { Upgrade: 'websocket', 'X-Parley-Device': device }), env)).status, 200);
  assert.equal(dispatched, room);
});

test('binary frames only, size limited, sent only to the other peer', async () => {
  const sent = [], closed = [];
  const sender = { deserializeAttachment: () => ({ device, session: 'one' }), close: (...args) => closed.push(args) };
  const peer = { deserializeAttachment: () => ({ device: 'c'.repeat(32), session: 'one' }), send: frame => sent.push(frame) };
  const duplicate = { deserializeAttachment: () => ({ device, session: 'one' }), send: () => assert.fail('same device should not receive frame') };
  const stalePeer = { deserializeAttachment: () => ({ device: 'd'.repeat(32), session: 'old' }), send: () => assert.fail('other sessions must not receive frames') };
  const relay = new RelayRoom({ getWebSockets: () => [sender, peer, duplicate, stalePeer] });
  const frame = new Uint8Array([1, 2, 3]).buffer;
  await relay.webSocketMessage(sender, frame);
  assert.deepEqual(sent, [frame]);
  await relay.webSocketMessage(sender, 'text');
  await relay.webSocketMessage(sender, new ArrayBuffer(0));
  await relay.webSocketMessage(sender, new ArrayBuffer(MAX_FRAME_BYTES + 1));
  assert.equal(closed.length, 3);
  assert.equal(sent.length, 1);
});

test('full rooms and duplicate live identities are rejected', async () => {
  const socket = id => ({ deserializeAttachment: () => ({ device: id }) });
  let peers = [socket(device)];
  const relay = new RelayRoom({ getWebSockets: () => peers });
  const headers = { Upgrade: 'websocket', 'X-Parley-Device': device };
  assert.equal((await relay.fetch(request('/', headers))).status, 409);
  peers = [socket(device), socket('c'.repeat(32))];
  assert.equal((await relay.fetch(request('/', { ...headers, 'X-Parley-Device': 'd'.repeat(32) }))).status, 409);
});

test('readiness is announced only when both peers are present', () => {
  const received = [];
  const peer = () => ({ send: frame => received.push([...new Uint8Array(frame)]) });
  announceReady([peer()]);
  assert.equal(received.length, 0);
  announceReady([peer(), peer()]);
  assert.deepEqual(received, [[...READY], [...READY]]);
});

test('disconnect closes the other end so reconnect uses a fresh session', async () => {
  const closed = [];
  const first = { deserializeAttachment: () => ({ session: 'old' }), close: (code, reason) => closed.push(['first', code, reason]) };
  const second = { deserializeAttachment: () => ({ session: 'old' }), close: (code, reason) => closed.push(['second', code, reason]) };
  const replacement = { deserializeAttachment: () => ({ session: 'new' }), close: () => assert.fail('new session must remain open') };
  const relay = new RelayRoom({ getWebSockets: () => [first, second, replacement] });
  await relay.webSocketClose(first, 1000);
  assert.deepEqual(closed, [['second', 1000, 'Peer disconnected'], ['first', 1000, 'Peer disconnected']]);
});
