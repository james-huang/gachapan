import assert from "node:assert/strict";
import { test } from "node:test";
import {readFile} from 'node:fs/promises';
import { loadIceServers, parseIceServers } from "../js/ice-servers.js";
import worker, { handleRequest } from "../workers/turn/index.js";

const endpoint = "https://gachapan-turn.example.workers.dev/turn-credentials";
const iceServers = [
  { urls: ["stun:stun.cloudflare.com:3478"] },
  { urls: ["turn:turn.cloudflare.com:3478?transport=udp", "turns:turn.cloudflare.com:443?transport=tcp"], username: "temporary-user", credential: "temporary-password" },
];
const environment = overrides => ({
  ALLOWED_ORIGINS: "https://gachapan.com,http://localhost:4173",
  TURN_KEY_ID: "test-key-id",
  TURN_KEY_API_TOKEN: "test-server-secret",
  TURN_RATE_LIMITER: { limit: async () => ({ success: true }) },
  ...overrides,
});
const request = (method = "POST", origin = "https://gachapan.com", path = "/turn-credentials") =>
  new Request(`https://worker.example${path}`, { method, headers: { Origin: origin, "CF-Connecting-IP": "192.0.2.1" } });

test("TURN credentials are requested once with no cookies or caching", async () => {
  let calls = 0;
  const result = await loadIceServers({ endpoint, fetcher: async (url, options) => {
    calls++;
    assert.equal(url, endpoint);
    assert.equal(options.method, "POST");
    assert.equal(options.credentials, "omit");
    assert.equal(options.cache, "no-store");
    assert.ok(options.signal instanceof AbortSignal);
    return Response.json({ iceServers });
  } });
  assert.equal(calls, 1);
  assert.deepEqual(result, iceServers);
});

test("unconfigured TURN stays offline and uses STUN without a request", async () => {
  const result = await loadIceServers({ endpoint: "", fetcher: () => assert.fail("no network request expected") });
  assert.deepEqual(result, [{ urls: "stun:stun.l.google.com:19302" }]);
});

test("TURN outages and malformed credentials fall back with a readable warning", async () => {
  for (const fetcher of [
    async () => { throw new Error("offline"); },
    async () => new Response("upstream failure", { status: 502 }),
    async () => Response.json({ iceServers: [{ urls: "turn:turn.cloudflare.com" }] }),
    async () => new Response("x".repeat(16_385)),
  ]) {
    const warnings = [];
    const result = await loadIceServers({ endpoint, fetcher, onWarning: text => warnings.push(text) });
    assert.deepEqual(result, [{ urls: "stun:stun.l.google.com:19302" }]);
    assert.equal(warnings.length, 1);
    assert.match(warnings[0], /direct connection/);
  }
});

test("canceling TURN setup stops room creation instead of falling back", async () => {
  const controller = new AbortController();
  const warnings = [];
  await assert.rejects(loadIceServers({ endpoint, signal: controller.signal, onWarning: text => warnings.push(text), fetcher: async () => {
    controller.abort();
    throw controller.signal.reason;
  } }), { name: "AbortError" });
  assert.equal(warnings.length, 0);
});

test("TURN credential fetch times out without hanging room setup", async () => {
  const warnings = [];
  const result = await loadIceServers({ endpoint, timeoutMs: 10, onWarning: message => warnings.push(message), fetcher: (_, { signal }) =>
    new Promise((resolve, reject) => signal.addEventListener("abort", () => reject(signal.reason), { once: true })) });
  assert.equal(warnings.length, 1);
  assert.equal(result[0].urls, "stun:stun.l.google.com:19302");
});

test("older native webviews can connect, time out, and cancel without newer AbortSignal helpers", async () => {
  const methods = [[AbortSignal, "any"], [AbortSignal, "timeout"], [AbortSignal.prototype, "throwIfAborted"]];
  const descriptors = methods.map(([owner, name]) => Object.getOwnPropertyDescriptor(owner, name));
  methods.forEach(([owner, name]) => Object.defineProperty(owner, name, {configurable: true, value: undefined}));
  try {
    const controller = new AbortController();
    assert.deepEqual(await loadIceServers({endpoint: "", signal: controller.signal}), [{urls: "stun:stun.l.google.com:19302"}]);
    let requestSignal;
    assert.deepEqual(await loadIceServers({endpoint, signal: controller.signal, fetcher: async (_, options) => {
      requestSignal = options.signal;
      return Response.json({iceServers});
    }}), iceServers);
    controller.abort();
    assert.equal(requestSignal.aborted, false, "completed requests detach room cancellation listeners");
    await assert.rejects(loadIceServers({endpoint: "", signal: controller.signal}), {name: "AbortError"});
    await assert.rejects(loadIceServers({endpoint: "", signal: {aborted: true}}), {name: "AbortError"});
    const warnings = [];
    const timedOut = await loadIceServers({endpoint, timeoutMs: 5, onWarning: text => warnings.push(text), fetcher: (_, {signal}) =>
      new Promise((resolve, reject) => signal.addEventListener("abort", () => reject(new Error("aborted")), {once: true}))});
    assert.equal(timedOut[0].urls, "stun:stun.l.google.com:19302");
    assert.equal(warnings.length, 1);
    const pending = new AbortController();
    await assert.rejects(loadIceServers({endpoint, signal: pending.signal, onWarning: () => assert.fail("room cancellation must not fall back"), fetcher: (_, {signal}) =>
      new Promise((resolve, reject) => {
        signal.addEventListener("abort", () => reject(new Error("aborted")), {once: true});
        pending.abort();
      })}), {name: "AbortError"});
  } finally {
    methods.forEach(([owner, name], index) => {
      if (descriptors[index]) Object.defineProperty(owner, name, descriptors[index]);
      else delete owner[name];
    });
  }
});

test("ICE parsing rejects non-WebRTC URLs and removes unexpected fields", () => {
  assert.throws(() => parseIceServers([{ urls: "https://example.com", username: "u", credential: "p" }]));
  assert.throws(() => parseIceServers([{ urls: "stun:example.com" }]));
  assert.deepEqual(parseIceServers(iceServers.map(server => ({ ...server, secret: "never-forward" }))), iceServers);
});

test("Worker only issues credentials to allowed origins and POST requests", async () => {
  const fetcher = () => assert.fail("should not call Cloudflare");
  for (const [req, status] of [
    [request("POST", "https://untrusted.example"), 403],
    [request("GET"), 405],
    [request("POST", "https://gachapan.com", "/other"), 404],
  ]) {
    assert.equal((await handleRequest(req, environment(), fetcher)).status, status);
  }
  const response = await handleRequest(request("OPTIONS"), environment(), fetcher);
  assert.equal(response.status, 204);
  assert.equal(response.headers.get("Access-Control-Allow-Origin"), "https://gachapan.com");
  assert.equal(response.headers.get("Access-Control-Allow-Methods"), "POST, OPTIONS");
});

test("the Worker configuration supports both native origins without allowing arbitrary custom schemes", async () => {
  const config = JSON.parse(await readFile(new URL('../workers/turn/wrangler.jsonc',import.meta.url),'utf8'));
  const env = environment({ALLOWED_ORIGINS:config.vars.ALLOWED_ORIGINS});
  for (const origin of ['https://localhost','capacitor://localhost']) {
    const response = await handleRequest(request('POST',origin),env,async () => Response.json({iceServers}));
    assert.equal(response.status,200);
    assert.equal(response.headers.get('Access-Control-Allow-Origin'),origin);
    assert.deepEqual(await response.json(),{iceServers});
  }
  const denied = await handleRequest(request('POST','capacitor://untrusted'),env,() => assert.fail('untrusted origin must not request credentials'));
  assert.equal(denied.status,403);
});

test("Worker keeps the TURN key server-side and returns only short-lived ICE fields", async () => {
  let calls = 0;
  const response = await handleRequest(request(), environment(), async (url, options) => {
    calls++;
    assert.equal(url, "https://rtc.live.cloudflare.com/v1/turn/keys/test-key-id/credentials/generate-ice-servers");
    assert.equal(options.headers.Authorization, "Bearer test-server-secret");
    assert.deepEqual(JSON.parse(options.body), { ttl: 3_600 });
    return Response.json({ iceServers, secret: "do-not-forward", other: true }, { status: 201 });
  });
  assert.equal(calls, 1);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("Cache-Control"), "no-store");
  assert.equal(response.headers.get("Vary"), "Origin");
  assert.deepEqual(await response.json(), { iceServers });
});

test("Worker accepts Cloudflare's execution context without treating it as fetch", async (t) => {
  t.mock.method(globalThis, "fetch", async () => Response.json({ iceServers }));
  const response = await worker.fetch(request(), environment(), { waitUntil() {} });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { iceServers });
});

test("Worker fails closed without secrets or rate limiter and throttles before minting credentials", async () => {
  const fetcher = () => assert.fail("must not mint credentials");
  for (const config of [{ TURN_KEY_ID: "" }, { TURN_KEY_API_TOKEN: "" }, { TURN_RATE_LIMITER: null }]) {
    assert.equal((await handleRequest(request(), environment(config), fetcher)).status, 503);
  }
  const response = await handleRequest(request(), environment({ TURN_RATE_LIMITER: { limit: async ({ key }) => {
    assert.equal(key, "192.0.2.1");
    return { success: false };
  } } }), fetcher);
  assert.equal(response.status, 429);
  assert.equal(response.headers.get("Retry-After"), "60");
});

test("Worker errors do not expose upstream responses or the permanent key", async () => {
  for (const fetcher of [
    async () => new Response("test-server-secret", { status: 401 }),
    async () => { throw new Error("test-server-secret"); },
    async () => Response.json({ iceServers: [] }),
  ]) {
    const response = await handleRequest(request(), environment(), fetcher);
    assert.equal(response.status, 502);
    assert.doesNotMatch(await response.text(), /test-server-secret/);
  }
  assert.equal(typeof worker.fetch, "function");
});
