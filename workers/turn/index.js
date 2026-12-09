import { parseIceServers } from "../../js/ice-servers.js";

const TTL_SECONDS = 3_600;

export async function handleRequest(request, env, fetcher = globalThis.fetch) {
  const url = new URL(request.url);
  const origin = request.headers.get("Origin");
  const allowed = (env.ALLOWED_ORIGINS || "").split(",").map(s => s.trim()).filter(Boolean);
  const headers = {
    "Cache-Control": "no-store",
    "Vary": "Origin",
    "Content-Type": "application/json",
  };
  const reply = (body, status = 200, extra = {}) => new Response(
    body === null ? null : JSON.stringify(body), { status, headers: { ...headers, ...extra } },
  );
  if (url.pathname !== "/turn-credentials") return reply({ error: "Not found." }, 404);
  if (!origin || !allowed.includes(origin)) return reply({ error: "Origin not allowed." }, 403);
  headers["Access-Control-Allow-Origin"] = origin;
  if (request.method === "OPTIONS") return reply(null, 204, {
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Max-Age": "86400",
  });
  if (request.method !== "POST") return reply({ error: "Method not allowed." }, 405, { Allow: "POST, OPTIONS" });
  if (!env.TURN_KEY_ID || !env.TURN_KEY_API_TOKEN || !env.TURN_RATE_LIMITER)
    return reply({ error: "Relay service is not configured." }, 503);
  try {
    const { success } = await env.TURN_RATE_LIMITER.limit({
      key: request.headers.get("CF-Connecting-IP") || "unknown",
    });
    if (!success) return reply({ error: "Please wait before requesting another connection." }, 429, { "Retry-After": "60" });
    const response = await fetcher(
      `https://rtc.live.cloudflare.com/v1/turn/keys/${encodeURIComponent(env.TURN_KEY_ID)}/credentials/generate-ice-servers`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${env.TURN_KEY_API_TOKEN}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ ttl: TTL_SECONDS }),
        signal: AbortSignal.timeout(4000),
      },
    );
    if (!response.ok) return reply({ error: "Relay service unavailable." }, 502);
    const { iceServers } = await response.json();
    return reply({ iceServers: parseIceServers(iceServers) });
  } catch {
    // Never return upstream bodies or credentials in error messages.
    return reply({ error: "Relay service unavailable." }, 502);
  }
}

export default {
  fetch(request, env) { return handleRequest(request, env); },
};
