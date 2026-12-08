# Parley relay

The relay forwards binary frames between at most two connected device IDs. It does not store messages or perform pairing, encryption or client authentication. Room and device identifiers are routing metadata, not credentials. Deploying this relay alone does not provide secure chat: clients must complete authenticated pairing, encrypt every message end-to-end, reject replays and verify their peer before using it. An attacker who learns a room ID can occupy a connection slot; use only with a client that implements those protections.

## Verified

The worker boots on the real Workers runtime and passes a live two-socket run:
a duplicate device is refused, both peers are told the room is ready, a binary
frame reaches the other peer unchanged, and an oversized frame closes the
sender. CI runs that live check after the unit tests, because the unit tests
inject fake sockets and cannot catch a worker the runtime refuses to start.

This is local workerd, not a deployed Worker: nothing here proves a Cloudflare
account, custom domain or billing setup works. That is still one `wrangler
deploy` away, and it is the one step that has not been exercised.

## Deploy

With Node.js 22 or later and a Cloudflare account, from the repository root:

```sh
cd relay
npm test                 # unit tests, no network
npx wrangler@4 login
npx wrangler@4 deploy
```

To run the same live two-socket check CI runs, start `npx wrangler@4 dev` in one
terminal and `npm run test:live` in another.

Cloudflare will print the HTTPS Worker URL. Configure that base URL in both clients once those settings exist. The Worker requires Durable Objects on the Cloudflare account. To deploy again, run `npx wrangler@4 deploy` from `relay/`. Costs, limits and availability depend on the Cloudflare account.

Clients connect with a WebSocket upgrade to `/v1/rooms/<64 lowercase hex characters>` and a 32-lowercase-hex `X-Parley-Device` header. These identifiers must be generated randomly by the clients; the relay never creates or authenticates them. Frames are binary, between 1 and 262144 bytes, and are forwarded only while the other peer is online. No offline queue or delivery guarantee exists. The service must not be treated as a substitute for end-to-end authentication, confidentiality, replay protection or local access control.
