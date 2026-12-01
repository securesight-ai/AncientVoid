/**
 * API keys: a loopback port per rule. A request goes to the rule's one target
 * and gets the value added there; what comes back has the value removed.
 * The caller chooses method, path (within the rule) and body — never the target.
 */
import { createServer, request as plainRequest, type IncomingHttpHeaders, type IncomingMessage, type ServerResponse } from "node:http";
import { request as tlsRequest } from "node:https";
import { chosen, type Service } from "./broker.ts";
import { secretsFile, type BrokerConfig, type HttpRule } from "./config.ts";
import { formsOf, redactor } from "./redact.ts";

const HOP = ["connection", "keep-alive", "proxy-authenticate", "proxy-authorization", "proxy-connection", "te", "trailer", "transfer-encoding", "upgrade"];
/** Credentials the caller may not bring along, whatever the rule uses. */
const NOT_FORWARDED = [...HOP, "host", "authorization", "cookie", "x-api-key", "api-key", "x-goog-api-key", "accept-encoding", "expect"];
const IDLE_MS = 10 * 60_000;

/** Why a request is not passed on; null when it may be. */
export function refusal(rule: HttpRule, url: string, headers: IncomingHttpHeaders): string | null {
  // A web page in the user's browser can reach loopback ports too.
  if (headers.origin !== undefined || headers["sec-fetch-site"] !== undefined) return "requests from a browser page are not forwarded";
  if (headers.host !== `127.0.0.1:${rule.port}` && headers.host !== `localhost:${rule.port}`) return "unexpected Host header";
  if (!url.startsWith("/") || url.startsWith("//")) return "only paths are forwarded";
  const path = url.split(/[?#]/, 1)[0]!;
  if (/\\|%2e|%2f|%5c|%00/i.test(path) || path.split("/").some((part) => /^\.\.?(;|$)/.test(part))) return "path with a detour";
  const allowed = rule.paths.some((prefix) => path === prefix || path.startsWith(prefix.endsWith("/") ? prefix : `${prefix}/`));
  return allowed ? null : "path outside the rule";
}

function sendError(res: ServerResponse, status: number, error: string): void {
  if (res.headersSent) {
    res.destroy();
    return;
  }
  res.writeHead(status, { "content-type": "application/json", connection: "close" });
  res.end(`${JSON.stringify({ error: `av-zugang: ${error}` })}\n`);
}

function without(headers: IncomingHttpHeaders, names: string[]): Record<string, string | string[]> {
  const listed = String(headers.connection ?? "").toLowerCase().split(",").map((name) => name.trim());
  const dropped = new Set([...names, ...listed]);
  return Object.fromEntries(Object.entries(headers).filter((entry): entry is [string, string | string[]] => entry[1] !== undefined && !dropped.has(entry[0])));
}

function forward(rule: HttpRule, config: BrokerConfig, req: IncomingMessage, res: ServerResponse): void {
  const url = req.url ?? "";
  const reason = refusal(rule, url, req.headers);
  if (reason) return sendError(res, 403, reason);
  const secret = config.secrets.get(rule.secret);
  if (secret === undefined) return sendError(res, 503, `${rule.secret} has no value — enter it with: sudoedit ${secretsFile(config.directory)}`);
  const headers = without(req.headers, [...NOT_FORWARDED, rule.header]);
  headers.host = rule.upstream.host;
  headers["accept-encoding"] = "identity";
  headers[rule.header] = rule.value.split("{secret}").join(secret);
  if (req.headers["transfer-encoding"] !== undefined) headers["transfer-encoding"] = "chunked";

  let outgoing;
  try {
    outgoing = (rule.upstream.protocol === "https:" ? tlsRequest : plainRequest)({
      protocol: rule.upstream.protocol,
      hostname: rule.upstream.hostname.replace(/^\[|\]$/g, ""),
      port: rule.upstream.port || undefined,
      method: req.method,
      path: url,
      headers,
      timeout: IDLE_MS,
    });
  } catch {
    // The reason could quote the header; it stays here.
    return sendError(res, 502, `the request could not be built; check that ${rule.secret} is a single line of plain characters`);
  }
  outgoing.on("timeout", () => outgoing.destroy(Object.assign(new Error("idle"), { code: "ETIMEDOUT" })));
  outgoing.on("error", (err: NodeJS.ErrnoException) => sendError(res, 502, `target not reachable (${err.code ?? "error"})`));
  outgoing.on("response", (reply) => relay(rule, secret, reply, res));
  res.on("close", () => outgoing.destroy());
  req.pipe(outgoing);
}

function relay(rule: HttpRule, secret: string, reply: IncomingMessage, res: ServerResponse): void {
  const status = reply.statusCode ?? 502;
  const drop = (message: string) => {
    reply.destroy();
    sendError(res, 502, message);
  };
  const headers = without(reply.headers, [...HOP, "content-length", "set-cookie"]);
  if (status >= 300 && status < 400 && reply.headers.location !== undefined) {
    let target: URL;
    try {
      target = new URL(reply.headers.location, rule.upstream);
    } catch {
      return drop("the target answered with a broken redirect");
    }
    if (target.origin !== rule.upstream.origin) return drop("redirect to another target refused");
    headers.location = `${target.pathname}${target.search}${target.hash}`;
  }
  const encoding = reply.headers["content-encoding"];
  // A packed answer could carry the value past the filter.
  if (encoding !== undefined && encoding !== "identity") return drop(`the target answered packed (${encoding.slice(0, 20)})`);

  const forms = formsOf([[rule.secret, secret]]);
  const clean = (text: string) => {
    const filter = redactor(forms);
    return Buffer.concat([filter.push(Buffer.from(text, "latin1")), filter.end()]).toString("latin1");
  };
  for (const [name, value] of Object.entries(headers)) headers[name] = Array.isArray(value) ? value.map(clean) : clean(value);
  res.writeHead(status, headers);
  res.flushHeaders();
  const filter = redactor(forms);
  reply.on("data", (chunk: Buffer) => {
    if (res.write(filter.push(chunk))) return;
    reply.pause();
    res.once("drain", () => reply.resume());
  });
  reply.on("end", () => res.end(filter.end()));
  reply.on("error", () => res.destroy());
}

/** One GET of the rule's `check` path, with the value added as usual. */
function tryRule(rule: HttpRule, secret: string | undefined): Promise<{ ok: boolean | null; detail: string }> {
  if (rule.check === undefined) return Promise.resolve({ ok: null, detail: 'no "check" path in the rule' });
  if (secret === undefined) return Promise.resolve({ ok: false, detail: `${rule.secret} has no value` });
  return new Promise((resolve) => {
    const failed = (detail: string) => resolve({ ok: false, detail });
    try {
      const outgoing = (rule.upstream.protocol === "https:" ? tlsRequest : plainRequest)(new URL(rule.check!, rule.upstream), {
        headers: { [rule.header]: rule.value.split("{secret}").join(secret) },
        timeout: 15_000,
      });
      outgoing.on("timeout", () => outgoing.destroy(Object.assign(new Error("idle"), { code: "ETIMEDOUT" })));
      outgoing.on("error", (err: NodeJS.ErrnoException) => failed(`target not reachable (${err.code ?? "error"})`));
      outgoing.on("response", (reply) => {
        reply.destroy();
        const status = reply.statusCode ?? 0;
        resolve({ ok: status >= 200 && status < 300, detail: `HTTP ${status}` });
      });
      outgoing.end();
    } catch {
      failed("the request could not be built");
    }
  });
}

export function httpService(): Service {
  return {
    check: async (config, name) => {
      const results = [];
      for (const [key, rule] of chosen(config.rules.http, name)) results.push({ kind: "http" as const, name: key, ...(await tryRule(rule, config.secrets.get(rule.secret))) });
      return results;
    },
    listeners: (current, config) =>
      [...config.rules.http].map(([name, rule]) => {
        const server = createServer((req, res) => {
          // The rule is fixed for this port; values are read as they are now.
          forward(rule, current(), req, res);
        });
        server.on("upgrade", (_req, socket) => socket.destroy());
        server.on("connect", (_req, socket) => socket.destroy());
        return {
          key: `http.${name}`,
          port: rule.port,
          signature: JSON.stringify({ ...rule, upstream: rule.upstream.href }),
          accept: (socket) => void server.emit("connection", socket),
        };
      }),
    describe: (config, listening) => ({
      http: [...config.rules.http].map(([name, rule]) => ({
        name,
        url: `http://127.0.0.1:${rule.port}`,
        secret: rule.secret,
        ready: config.secrets.has(rule.secret) && listening(`http.${name}`),
      })),
    }),
  };
}
