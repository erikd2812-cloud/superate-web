import { headers } from "next/headers";

const PRODUCTION_ORIGIN = "https://superate-web.edavid021129.workers.dev";
const ALLOWED_ORIGINS = new Set([
  PRODUCTION_ORIGIN,
  "https://feature-usernames-superate-web.edavid021129.workers.dev",
]);

// Only accept exact, known origins. Never build authentication redirects from an
// arbitrary Host or forwarded-host header.
export async function getSiteOrigin() {
  const requestHeaders = await headers();
  const origin = requestHeaders.get("origin");
  if (origin && ALLOWED_ORIGINS.has(origin)) return origin;
  const host = requestHeaders.get("host");
  const hostOrigin = host ? `https://${host}` : null;
  return hostOrigin && ALLOWED_ORIGINS.has(hostOrigin) ? hostOrigin : PRODUCTION_ORIGIN;
}
