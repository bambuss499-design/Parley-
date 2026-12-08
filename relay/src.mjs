// The relay only routes opaque ciphertext. Pairing and authentication are
// performed end-to-end by clients; room IDs are random routing identifiers,
// not credentials. Do not log room IDs, device IDs, or message contents.
const MAX_FRAME_BYTES = 256 * 1024;
// Unauthenticated transport readiness only; never use this as identity or proof.
// Not exported: the runtime treats every named export as an entry point and
// refuses to start the worker over a constant. Tests reach it via internals.
const READY = new Uint8Array([80, 65, 82, 76, 69, 89, 45, 82, 69, 65, 68, 89, 45, 49]);
function announceReady(peers) {
  if (peers.length !== 2) return;
  for (const peer of peers) { try { peer.send(READY.buffer.slice(0)); } catch { /* peer already closed */ } }
}
const ROOM = /^[a-f0-9]{64}$/;
const DEVICE = /^[a-f0-9]{32}$/;

export const internals = { READY, announceReady, MAX_FRAME_BYTES };

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const match = /^\/v1\/rooms\/([a-f0-9]{64})$/.exec(url.pathname);
    if (request.method !== 'GET' || !match || !ROOM.test(match[1])) return new Response('Not found', { status: 404 });
    if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') return new Response('WebSocket required', { status: 426 });
    if (!DEVICE.test(request.headers.get('X-Parley-Device') ?? '')) return new Response('Invalid device ID', { status: 400 });
    const id = env.ROOMS.idFromName(match[1]);
    return env.ROOMS.get(id).fetch(request);
  },
};

// Cloudflare requires Durable Object classes to extend DurableObject. Node's
// test runner has no such global, so fall back to an empty base there.
const DurableObjectBase = globalThis.DurableObject ?? class {};

export class RelayRoom extends DurableObjectBase {
  constructor(ctx, env) {
    super(ctx, env);
    this.ctx = ctx;
  }

  async fetch(request) {
    if (request.method !== 'GET' || request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') return new Response('WebSocket required', { status: 426 });
    const device = request.headers.get('X-Parley-Device') ?? '';
    if (!DEVICE.test(device)) return new Response('Invalid device ID', { status: 400 });
    const peers = this.ctx.getWebSockets();
    if (peers.some(peer => peer.deserializeAttachment()?.device === device)) return new Response('Device already connected', { status: 409 });
    if (peers.length >= 2) return new Response('Room is full', { status: 409 });
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    server.serializeAttachment({ device });
    this.ctx.acceptWebSocket(server);
    const connected = this.ctx.getWebSockets();
    if (connected.length === 2) {
      const session = crypto.randomUUID();
      for (const peer of connected) peer.serializeAttachment({ ...peer.deserializeAttachment(), session });
    }
    announceReady(connected);
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(socket, message) {
    // Only binary encrypted frames are accepted. The relay cannot distinguish
    // ciphertext from other binary data; clients must authenticate every frame.
    if (!(message instanceof ArrayBuffer) || message.byteLength === 0 || message.byteLength > MAX_FRAME_BYTES) {
      socket.close(1003, 'Invalid frame');
      return;
    }
    const sender = socket.deserializeAttachment();
    if (!sender?.session) return; // No peer yet; there is deliberately no queue.
    for (const peer of this.ctx.getWebSockets()) {
      const target = peer.deserializeAttachment();
      if (peer !== socket && target?.session === sender.session && target.device !== sender.device) {
        try { peer.send(message); } catch { /* disconnected peer; no server-side queue */ }
      }
    }
  }

  // A relay session is a pair, not a persistent mailbox. Closing both ends
  // ensures a reconnect starts a fresh authenticated session rather than
  // sending readiness into an existing encrypted stream.
  closeSession(socket, code, reason) {
    const session = socket.deserializeAttachment()?.session;
    for (const peer of this.ctx.getWebSockets()) {
      if (peer === socket || !session || peer.deserializeAttachment()?.session !== session) continue;
      try { peer.close(code, reason); } catch { /* already closed */ }
    }
    try { socket.close(code, reason); } catch { /* already closed */ }
  }
  async webSocketClose(socket, code) {
    this.closeSession(socket, code === 1000 || code === 1001 ? code : 1000, 'Peer disconnected');
  }
  async webSocketError(socket) {
    this.closeSession(socket, 1011, 'Connection error');
  }
}
