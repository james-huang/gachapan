import { TURN_CREDENTIALS_URL } from "./network-config.js";

const DIRECT_SERVERS = [{ urls: "stun:stun.l.google.com:19302" }];

function checkAborted(signal) {
  if (signal?.aborted) throw signal.reason ?? new DOMException("Room connection canceled.", "AbortError");
}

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
  checkAborted(signal);
  if (!endpoint) return structuredClone(DIRECT_SERVERS);
  // AbortSignal.any, timeout, and throwIfAborted are newer than the minimum
  // supported WKWebView/System WebView. Compose cancellation with the original
  // AbortController API so those devices can still create and join rooms.
  const controller = new AbortController();
  const cancel = () => controller.abort(signal.reason);
  signal?.addEventListener("abort", cancel, {once: true});
  const timer = setTimeout(() => controller.abort(), timeoutMs);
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
      signal: controller.signal,
    });
    if (!response.ok) throw new Error("Relay service unavailable.");
    const wire = await response.text();
    if (wire.length > 16_384) throw new Error("Relay response too large.");
    const result = parseIceServers(JSON.parse(wire).iceServers);
    checkAborted(signal);
    return result;
  } catch (error) {
    checkAborted(signal);
    onWarning("Relay service is unavailable. Trying a direct connection; some networks may not connect.");
    return structuredClone(DIRECT_SERVERS);
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", cancel);
  }
}
