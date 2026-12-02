import { join } from "node:path";

/** Content-Security-Policy and friends for the HTML page. Tighten further per app. */
export const PAGE_HEADERS: Record<string, string> = {
  "Content-Security-Policy":
    "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; " +
    "font-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
};

/**
 * Production: serves the prebuilt frontend with the headers an HTML-import route
 * can't carry. Build it with: bun build ./web/index.html --production --outdir=dist/public
 * Only files present at startup are served, so no request path can escape the folder.
 */
export function staticSite(dir: string) {
  const files = new Set([...new Bun.Glob("**/*").scanSync({ cwd: dir })].map((f) => "/" + f.replaceAll("\\", "/")));
  const page = () => new Response(Bun.file(join(dir, "index.html")), {
    headers: { ...PAGE_HEADERS, "Content-Type": "text/html;charset=utf-8", "Cache-Control": "no-cache" },
  });
  return (req: Request) => {
    const path = new URL(req.url).pathname;
    if (path === "/" || path === "/index.html" || !files.has(path)) return page(); // client-side routes get the app
    return new Response(Bun.file(join(dir, path)), {
      headers: { "Cache-Control": "public, max-age=31536000, immutable", "X-Content-Type-Options": "nosniff" },
    });
  };
}
