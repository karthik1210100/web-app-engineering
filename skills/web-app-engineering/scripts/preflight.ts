#!/usr/bin/env bun
// Preflight risk scan for Bun + React code: a fast grep for patterns that are
// usually bugs (injection, leaked errors, weak randomness, boundary breaks).
// Every hit is a question to answer: fix it, or say why it is safe.
// It finds candidates; it proves nothing about code it doesn't flag.
//
//   bun preflight.ts [paths…]        default: src web
//
// Exit code 1 when a "high" finding exists.
import { readFileSync, statSync } from "node:fs";
import { basename, join, resolve } from "node:path";

type Severity = "high" | "medium" | "info";
type Rule = {
  id: string; severity: Severity; pattern: RegExp; message: string;
  skipTests?: boolean;  // don't scan *.test.* files and test/ folders
  only?: RegExp;        // scan only files whose path matches
  except?: RegExp;      // skip files whose path matches
  unless?: RegExp;      // skip lines that also match this
  after?: RegExp;       // flag only when one of the 2 lines above matches this
  notAfter?: RegExp;    // skip when one of the 2 lines above matches this
  spans?: "template" | "call"; // match through the template literal or the call that opens on the line
};

const RULES: Rule[] = [
  // SQL text is the first argument of query/prepare/run/exec. A template passed to .all()/.get() is a
  // bound value, an UPPER_CASE constant is fixed text, and PRAGMA user_version can't take a parameter.
  { id: "sql-interpolation", severity: "high", spans: "template", unless: /PRAGMA\s+user_version\s*=\s*\$\{/i,
    pattern: /\.(query|prepare|run|exec)\(\s*`[^`]*\$\{(?![A-Z][A-Z0-9_]*(\[[^\]\n]+\])?\})/,
    message: "SQL text built with ${…}: pass values as parameters ($name) instead" },
  { id: "sql-concat", severity: "high", pattern: /["'`]\s*(SELECT|INSERT|UPDATE|DELETE)\b[^"'`]*["'`]\s*\+|\+\s*["'`][^"'`]*\b(WHERE|AND|OR|ORDER BY|LIMIT)\b/i,
    message: "SQL text built by concatenation: use parameters, and an allowlist for identifiers" },
  { id: "sql-unsafe", severity: "medium", pattern: /\bsql\.unsafe\(/, message: "sql.unsafe(): confirm no user input reaches the SQL text" },
  { id: "eval", severity: "high", pattern: /\beval\(|new Function\(/, message: "eval / new Function on a string" },
  { id: "inner-html", severity: "high", pattern: /dangerouslySetInnerHTML|\.innerHTML\s*=/, message: "raw HTML: sanitize with DOMPurify, or render text" },
  { id: "weak-random", severity: "high", pattern: /Math\.random\(/, skipTests: true,
    // Timing randomness, when the random number itself feeds a sleep or a delay value: nothing relies on it being unpredictable.
    unless: /(sleep\w*|setTimeout)\([^;]*Math\.random|\b\w*(jitter|backoff|delay)\w*\s*[=:]\s*[^;,}]*Math\.random/i,
    message: "Math.random() is predictable: use crypto.getRandomValues / crypto.randomUUID for ids, codes and tokens" },
  { id: "weak-hash", severity: "high", pattern: /(createHash|CryptoHasher)\(\s*["'](md5|sha1)["']/i,
    message: "MD5/SHA-1: use Bun.password (argon2id) for passwords, SHA-256 or better elsewhere" },
  { id: "cors-wildcard", severity: "high", pattern: /Access-Control-Allow-Origin["']?\s*[:,]\s*["']\*["']/i,
    message: "CORS * : a same-origin app needs no CORS headers; otherwise use an allowlist" },
  { id: "error-stack", severity: "high", skipTests: true, unless: /console\.|log(ger)?\./,
    pattern: /stack\s*:\s*\w+\.stack|\b(send|json|reply|respond|Response\.json|new Response)\([^\n]*\.stack\b/,
    message: "a stack trace in a response: return a generic message and log the detail" },
  // A message from a deliberate, user-facing error class (checked with instanceof) is fine to send.
  { id: "error-message", severity: "high", skipTests: true, unless: /console\.|log(ger)?\.|instanceof\s+\w+/,
    // An instanceof check, or a helper whose parameter is typed as the app's own error (err: HttpError): its message is
    // meant for users. Not an error handler: Bun.serve's error(), onError and (err, req, res, next) get every error,
    // whatever the annotation says, since nothing checks it at runtime.
    notAfter: /instanceof\s+\w*(Error|Exception|Problem)\b|^(?!.*(\b(error|onError|handleError|errorHandler)\s*(\(|:\s*(async\s*)?(\(|function\b)|=\s*(async\s*)?\()|\bnext\b\s*[:,)]))(?=.*\berr(or)?\??\s*:\s*\w*(Http|App|Api|Domain|Public|User|Client)\w*(Error|Exception|Problem)\b)/,
    pattern: /\b(send|json|reply|respond|Response\.json|new Response)\([^\n]*(\berr(or)?\.message|String\(err(or)?\))/,
    message: "an unexpected error's message in a response: return a generic message and log the detail" },
  { id: "password-fast-hash", severity: "high", pattern: /password[^\n]*(CryptoHasher|createHash|sha256|sha512)|(CryptoHasher|createHash)[^\n]*password/i,
    message: "a fast hash for passwords: use Bun.password.hash (argon2id), and rehash old hashes at the next login" },
  // Only a literal cookie string is judged here; a helper that builds the cookie is checked by cookie-string.
  { id: "cookie-no-httponly", severity: "high", pattern: /Set-Cookie["']?\s*[:,]\s*[`"']/i, unless: /HttpOnly/i,
    message: "a cookie set by hand without HttpOnly: use req.cookies.set(name, value, { httpOnly: true, sameSite: \"lax\", secure })" },
  { id: "cookie-string", severity: "medium", skipTests: true, unless: /HttpOnly/i,
    pattern: /[`"'][\w.-]+=(\$\{[^}]+\}|[^"'`;\s]*);\s*(Path|Max-Age|Expires|Domain|SameSite|Secure)\b/i,
    message: "a cookie string without HttpOnly: a session cookie needs HttpOnly and SameSite" },
  // "after" needs a loop that opens a body (the line ends in { or =>), not a one-line .map(x => x.id).
  { id: "query-in-loop", severity: "medium", pattern: /\b(db|sql|tx)\.(query|prepare)\(|\bsql`|\bawait\s+\w+Repo\w*\./,
    after: /(\bfor\s*\(.*\)|\.(forEach|map|flatMap)\(.*=>)\s*\{?\s*$/,
    message: "a query inside a loop: likely N+1; load the rows in one query (JOIN, or IN with json_each)" },
  { id: "hardcoded-secret", severity: "high", skipTests: true,
    // The key must start a name (not "new-password" inside a string, as in autoComplete ternaries).
    pattern: /(^|[\s{,(])["']?(api[_-]?key|secret|password|passwd|token|private[_-]?key)["']?\s*[:=]\s*["'][A-Za-z0-9_\-+/=]{12,}["']/i,
    message: "a literal that looks like a secret: read it from config" },
  { id: "cookie-flags", severity: "high", pattern: /httpOnly\s*:\s*false|sameSite\s*:\s*["']none["']/i,
    message: "a weakened cookie: session cookies need httpOnly and SameSite=Lax (or Strict)" },
  { id: "env-inline", severity: "high", pattern: /env\s*=\s*["']inline["']/, message: "[serve.static] env = \"inline\" ships every env var to the browser: use \"PUBLIC_*\"" },
  { id: "dev-mode", severity: "medium", pattern: /development\s*:\s*true/, skipTests: true, message: "development: true hard-coded: derive it from config so production is false" },
  { id: "env-outside-config", severity: "medium", pattern: /process\.env|Bun\.env/, skipTests: true, except: /config\.(ts|js)$/,
    message: "environment read outside the one config module (src/config.ts): pass typed config in" },
  { id: "fetch-in-component", severity: "medium", pattern: /\bfetch\(/, only: /\.tsx$/, skipTests: true,
    message: "fetch() in a component: go through the API client (web/api)" },
  { id: "fetch-no-timeout", severity: "medium", spans: "call", pattern: /\bawait fetch\((?![\s\S]*\bsignal\b)/, skipTests: true, except: /\.tsx$|(^|\/)(web|frontend|client|public)\//,
    message: "server-side fetch without a signal: add AbortSignal.timeout(ms)" },
  // db.exec() is SQL (see sql-interpolation); only a bare or child_process exec/spawn runs a shell.
  { id: "shell-string", severity: "high",
    pattern: /((?<![.\w])|\b(child_process|childProcess|cp)\.)(exec|execSync|spawn|spawnSync)\(\s*`[^`]*\$\{|["']sh["'],\s*["']-c["']/,
    message: "a shell command built from a string: use Bun.$ (escapes values) with fixed command names" },
  // A redirect whose target is a return path from the request: a phishing link that starts on your domain.
  { id: "open-redirect", severity: "high",
    pattern: /(\bLocation["']?\s*:|Response\.redirect\()\s*([^,)}]*searchParams\.get|(next|returnTo|return_?to|redirect_?to|redirect_?uri|continue|callback_?url|dest(ination)?)\b\s*[,)}])/i,
    message: "redirect to a target taken from the request: allow only same-site paths (one leading /, not //) or a fixed list" },
  // === on a secret leaks how many leading characters matched; presence checks against null or "" are fine.
  { id: "timing-unsafe-compare", severity: "medium", skipTests: true,
    // typeof and .length comparisons don't match on their own, so a guard before the real compare exempts nothing.
    pattern: /\b\w*(token|secret|signature|hmac|digest|api_?key)\w*\s*[!=]==\s*(?!null\b|undefined\b|["'`]{2}|\d)[\w$]|[!=]==\s*[\w$.]*(token|secret|signature|hmac|api_?key)\w*\b(?!\.length)/i,
    message: "a secret compared with ===: compare with crypto.timingSafeEqual on equal-length buffers, or compare hashes" },
  // Keys from a raw request body become columns: a client can set role, owner_id or balance.
  { id: "mass-assignment", severity: "high", skipTests: true,
    pattern: /Object\.(keys|entries)\(\s*(body|payload|changes|patch|updates|req\.body|await\s+req\.json\(\))\s*\)|Object\.assign\(\s*[\w.]+\s*,\s*(body|payload|changes|req\.body|await\s+req\.json\(\))\s*\)|\b(insert|update|create|upsert|save)\w*\(\s*\{\s*\.\.\.(body|payload|changes|req\.body|await\s+req\.json\(\))/,
    message: "fields copied from a request body: name the fields a client may set (or parse with a strict schema), so role and ownership columns stay server-side" },
  { id: "offset-pagination", severity: "info", pattern: /\bOFFSET\b/i, message: "OFFSET pagination slows down with depth: consider keyset pagination" },
  { id: "select-star", severity: "info", pattern: /SELECT\s+\*/i, skipTests: true, message: "SELECT * on a hot path: select the columns you use" },
  { id: "log-secret", severity: "medium", pattern: /console\.(log|info|error|warn)\([^\n]*(password|token|secret|authorization|cookie)/i, skipTests: true,
    except: /(^|\/)(cli|scripts|bin)\/|seed\.[jt]s$/,  // an operator tool printing a value it just made is its output
    message: "a log line that may contain a secret" },
];

const SKIP_DIRS = /(^|\/)(node_modules|dist|build|coverage|\.git)(\/|$)/;
const EXT = /\.(ts|tsx|js|jsx|mjs|cjs|toml)$/;
const isTest = (p: string) => /\.(test|spec)\.[jt]sx?$|(^|\/)(test|tests|__tests__)\//.test(p);

// Each file with its path from the scanned folder's own name down ("web/api/client.ts"). Test detection
// and only/except look at that, so folders above it (a project kept in ~/tests/app) change nothing.
function files(root: string): { file: string; rel: string }[] {
  const st = statSync(root, { throwIfNoEntry: false });
  if (!st) return [];
  if (st.isFile()) return [{ file: root, rel: basename(root) }];
  const base = resolve(root) === process.cwd() ? "" : basename(resolve(root));
  return [...new Bun.Glob("**/*").scanSync({ cwd: root })]
    .map((f) => ({ file: join(root, f), rel: base ? join(base, f) : f }))
    .filter(({ rel }) => !SKIP_DIRS.test(rel) && EXT.test(rel));
}

// The line, plus the following lines up to the backtick that closes a template literal it leaves open
// (so a multi-line SQL template is judged whole). At most 40 lines.
const ticks = (s: string) => (s.match(/`/g) ?? []).length;

/** For each line, whether it starts inside a template literal (an odd number of backticks above it). Comment
 *  lines don't count: a backtick mentioned in a comment would invert the state for the rest of the file. */
function insideTemplate(lines: string[]): boolean[] {
  let open = false;
  return lines.map((line) => {
    const was = open;
    if (!(!open && /^\s*(\/\/|\*|\/\*)/.test(line)) && ticks(line) % 2 === 1) open = !open;
    return was;
  });
}

/** The line, plus the following lines up to the backtick that closes a template opened on it. A line that
 *  closes a template begun above has an odd count too, but it opens nothing. */
function throughTemplate(lines: string[], inside: boolean[], i: number): string {
  let text = lines[i]!;
  // A line that opens a call's template, such as db.query(`, opens one whatever the count above says: a stray
  // backtick elsewhere (in a regex, say) must not hide the SQL below it.
  if (inside[i] && !/\(\s*`/.test(text)) return text;
  for (let j = i + 1; ticks(text) % 2 === 1 && j < Math.min(lines.length, i + 40); j++) text += "\n" + lines[j];
  return text;
}

/** The line, plus the following lines until the parentheses opened on it balance (an options object). */
function throughCall(lines: string[], i: number): string {
  const depth = (s: string) => (s.match(/\(/g) ?? []).length - (s.match(/\)/g) ?? []).length;
  let text = lines[i]!;
  for (let j = i + 1; depth(text) > 0 && j < Math.min(lines.length, i + 15); j++) text += "\n" + lines[j];
  return text;
}

const roots = process.argv.slice(2);
const targets = (roots.length ? roots : ["src", "web"]).flatMap(files);
const findings: { file: string; line: number; rule: Rule; text: string }[] = [];

for (const { file, rel } of targets) {
  const lines = readFileSync(file, "utf8").split("\n");
  const inside = insideTemplate(lines);
  for (const rule of RULES) {
    if (rule.skipTests && isTest(rel)) continue;
    if (rule.only && !rule.only.test(rel)) continue;
    if (rule.except && rule.except.test(rel)) continue;
    lines.forEach((text, i) => {
      if (/preflight-ignore/.test(text) || /^\s*(\/\/|\*|#)/.test(text)) return;
      const subject = rule.spans === "template" ? throughTemplate(lines, inside, i) : rule.spans === "call" ? throughCall(lines, i) : text;
      if (!rule.pattern.test(subject) || rule.unless?.test(subject)) return;
      const above = lines.slice(Math.max(0, i - 2), i);
      if (rule.after && !above.some((l) => rule.after!.test(l))) return;
      if (rule.notAfter && above.some((l) => rule.notAfter!.test(l))) return;
      findings.push({ file, line: i + 1, rule, text: text.trim().slice(0, 140) });
    });
  }
}

const order: Severity[] = ["high", "medium", "info"];
findings.sort((a, b) => order.indexOf(a.rule.severity) - order.indexOf(b.rule.severity) || a.file.localeCompare(b.file) || a.line - b.line);
for (const f of findings) console.log(`${f.file}:${f.line}  [${f.rule.severity}] ${f.rule.id}: ${f.rule.message}\n    ${f.text}`);
const tally = Object.fromEntries(order.map((s) => [s, findings.filter((f) => f.rule.severity === s).length]));
console.log(`\npreflight: scanned ${targets.length} files: ${tally.high} high, ${tally.medium} medium, ${tally.info} info`);
console.log("Each hit needs a fix or a reason it is safe (mark a reviewed line with a // preflight-ignore comment).");
process.exit(tally.high ? 1 : 0);
