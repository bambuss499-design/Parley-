// Live end-to-end against the real Workers runtime (workerd via wrangler dev).
// Run after the dev server is listening; see .github/workflows/relay.yml.
const base = process.env.RELAY_BASE ?? 'ws://127.0.0.1:8799';
const room = 'a3'.repeat(32);
const READY = Buffer.from('PARLEY-READY-1');

function dial(device) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`${base}/v1/rooms/${room}`, { headers: { 'X-Parley-Device': device } });
    ws.binaryType = 'arraybuffer';
    const timer = setTimeout(() => reject(new Error(`${device}: dial timeout`)), 10_000);
    ws.onopen = () => { clearTimeout(timer); resolve(ws); };
    ws.onerror = () => { clearTimeout(timer); reject(new Error(`${device}: dial failed`)); };
  });
}
function next(ws, ms = 10_000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('frame timeout')), ms);
    ws.onmessage = (event) => { clearTimeout(timer); ws.onmessage = null; resolve(Buffer.from(event.data)); };
  });
}

const check = (name, ok) => {
  console.log(`${ok ? 'ok' : 'not ok'} - ${name}`);
  if (!ok) process.exitCode = 1;
};

const first = await dial('b1'.repeat(16));

let duplicateRefused = false;
try {
  const duplicate = await dial('b1'.repeat(16));
  await new Promise((r) => setTimeout(r, 500));
  duplicateRefused = duplicate.readyState !== 1;
  duplicate.close();
} catch {
  duplicateRefused = true;
}
check('a second socket for the same device is refused', duplicateRefused);

const readyFirst = next(first);
const second = await dial('c2'.repeat(16));
const [readyA, readyB] = await Promise.all([readyFirst, next(second)]);
check('both peers are told the room is ready', readyA.equals(READY) && readyB.equals(READY));

const payload = Buffer.from([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
const incoming = next(second);
first.send(payload);
check('a binary frame reaches the other peer unchanged', (await incoming).equals(payload));

let closeCode = null;
first.onclose = (event) => { closeCode = event.code; };
first.send(new Uint8Array(256 * 1024 + 1));
await new Promise((r) => setTimeout(r, 1500));
check('an oversized frame closes the sender instead of forwarding', closeCode === 1003);

try { first.close(); second.close(); } catch { /* already closed */ }
