import { TURN_CREDENTIALS_URL } from "./network-config.js";

const DIRECT_SERVERS = [{ urls: "stun:stun.l.google.com:19302" }];

// Copy only the fields WebRTC needs; reject malformed or oversized responses.
export function parseIceServers(servers) {
  if (!Array.isArray(servers) || !servers.length || servers.length > 8)
    throw new Error("Invalid relay configuration.");
  let hasTurn = false;
  const result = servers.map((server) => {
    const urls = typeof server?.urls === "string" ? [server.urls] : server?.urls;
    if (!Array.isArray(urls) || !urls.length || urls.length > 8 ||
        urls.some(url => typeof url !== "string" || url.length > 256 ||
          !/^(?:stun|stuns|turn|turns):[^\s]+$/.test(url)))
      throw new Error("Invalid relay configuration.");
    const relay = urls.some(url => /^turns?:/.test(url));
    if (relay && [server.username, server.credential].some(value =>
      typeof value !== "string" || !value || value.length > 1024))
      throw new Error("Invalid relay credentials.");
    hasTurn ||= relay;
    return relay
      ? { urls: [...urls], username: server.username, credential: server.credential }
      : { urls: [...urls] };
  });
  if (!hasTurn) throw new Error("No relay servers available.");
  return result;
}

export async function loadIceServers({
  signal, endpoint = TURN_CREDENTIALS_URL, fetcher = globalThis.fetch,
  onWarning = () => {}, timeoutMs = 5000,
} = {}) {
  signal?.throwIfAborted();
  if (!endpoint) return structuredClone(DIRECT_SERVERS);
  try {
    const url = new URL(endpoint);
    if (url.protocol !== "https:" && !(url.protocol === "http:" &&
        ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)))
      throw new Error("Relay endpoint requires HTTPS.");
    const response = await fetcher(url.href, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "omit",
      cache: "no-store",
      referrerPolicy: "no-referrer",
      signal: signal
        ? AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)])
        : AbortSignal.timeout(timeoutMs),
    });
    if (!response.ok) throw new Error("Relay service unavailable.");
    const wire = await response.text();
    if (wire.length > 16_384) throw new Error("Relay response too large.");
    const result = parseIceServers(JSON.parse(wire).iceServers);
    signal?.throwIfAborted();
    return result;
  } catch (error) {
    signal?.throwIfAborted();
    onWarning("Relay service is unavailable. Trying a direct connection; some networks may not connect.");
    return structuredClone(DIRECT_SERVERS);
  }
}
