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
  return origin && ALLOWED_ORIGINS.has(origin) ? origin : PRODUCTION_ORIGIN;
}
