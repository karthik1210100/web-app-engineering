export const SESSION_COOKIE = "sid";

const BASE_HEADERS: Record<string, string> = {
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Cross-Origin-Opener-Policy": "same-origin",
};

/** Adds the headers every API response should carry. */
export function withSecurityHeaders(res: Response, production: boolean): Response {
  for (const [k, v] of Object.entries(BASE_HEADERS)) res.headers.set(k, v);
  if (production) res.headers.set("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  if (!res.headers.has("Cache-Control")) res.headers.set("Cache-Control", "no-store");
  return res;
}

/**
 * CSRF defence for cookie-authenticated JSON APIs: browsers mark cross-site
 * requests with Sec-Fetch-Site and Origin. Requests without either come from
 * non-browser clients, which can't ride a victim's cookies.
 */
export function isCrossSite(req: Request, publicOrigin: string): boolean {
  if (req.method === "GET" || req.method === "HEAD" || req.method === "OPTIONS") return false;
  const site = req.headers.get("sec-fetch-site");
  if (site) return site !== "same-origin" && site !== "none";
  const origin = req.headers.get("origin");
  return origin !== null && origin !== publicOrigin;
}
