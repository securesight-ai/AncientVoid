import { createServer, request, type IncomingHttpHeaders, type Server, type ServerResponse } from "node:http";
import { connect } from "node:net";
import { gzipSync } from "node:zlib";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { brokerCheck, brokerList } from "../src/control-client.ts";
import { httpService, refusal } from "../src/http-proxy.ts";
import { freePort, testBroker } from "./support.ts";

const KEY = "sk-Sanddorn-8812/qx";
let upstream: Server;
let upstreamUrl: string;
let seen: { method: string; url: string; headers: IncomingHttpHeaders; body: string }[] = [];
let reply: (res: ServerResponse) => void;
let broker: Awaited<ReturnType<typeof testBroker>>;
let port: number;

beforeAll(async () => {
  upstream = createServer((req, res) => {
    let body = "";
    req.on("data", (chunk: Buffer) => (body += chunk));
    req.on("end", () => {
      seen.push({ method: req.method!, url: req.url!, headers: req.headers, body });
      reply(res);
    });
  });
  await new Promise<void>((resolve) => upstream.listen(0, "127.0.0.1", resolve));
  upstreamUrl = `http://127.0.0.1:${(upstream.address() as { port: number }).port}`;
  port = await freePort();
  broker = await testBroker([httpService()]);
  await broker.secrets({ DIENST_KEY: KEY });
  await broker.rules({ http: { dienst: { port, upstream: upstreamUrl, secret: "DIENST_KEY", paths: ["/v1"] } } });
  await broker.broker.start();
});
afterAll(async () => {
  await broker.close();
  upstream.closeAllConnections();
  await new Promise((resolve) => upstream.close(resolve));
});
beforeEach(() => {
  seen = [];
  reply = (res) => void res.end("ok");
});

interface Answer {
  status: number;
  headers: IncomingHttpHeaders;
  body: string;
}
function call(path: string, options: { method?: string; headers?: Record<string, string>; chunks?: string[] } = {}): Promise<Answer> {
  return new Promise((resolve, reject) => {
    const req = request({ host: "127.0.0.1", port, path, method: options.method ?? "GET", headers: options.headers, agent: false }, (res) => {
      let body = "";
      res.on("data", (chunk: Buffer) => (body += chunk));
      res.on("end", () => resolve({ status: res.statusCode!, headers: res.headers, body }));
      res.on("error", reject);
    });
    req.on("error", reject);
    for (const chunk of options.chunks ?? []) req.write(chunk);
    req.end();
  });
}

describe("API proxy (EPIC-P97 AC-P97-8, ADR-0139)", () => {
  it("adds the value, drops what the caller brought, and passes the request on", async () => {
    const result = await call("/v1/models?x=1", {
      method: "POST",
      headers: { authorization: "Bearer fremd", cookie: "a=b", "x-api-key": "fremd", "accept-encoding": "gzip", range: "bytes=0-3", "x-eigen": "bleibt", connection: "x-weg", "x-weg": "1" },
      chunks: ["teil1 ", "teil2"],
    });
    expect(result).toMatchObject({ status: 200, body: "ok" });
    expect(seen).toHaveLength(1);
    expect(seen[0]).toMatchObject({ method: "POST", url: "/v1/models?x=1", body: "teil1 teil2" });
    expect(seen[0]!.headers).toMatchObject({ authorization: `Bearer ${KEY}`, host: new URL(upstreamUrl).host, "accept-encoding": "identity", "x-eigen": "bleibt" });
    for (const name of ["cookie", "x-api-key", "x-weg", "range"]) expect(seen[0]!.headers[name]).toBeUndefined();
  });

  it("carries a chunked body on a method that has none by default", async () => {
    await call("/v1/x", { method: "DELETE", headers: { "transfer-encoding": "chunked" }, chunks: ["weg"] });
    expect(seen[0]!.body).toBe("weg");
  });

  it("removes the value from headers and a body split across chunks", async () => {
    reply = (res) => {
      const [head, tail] = [`bad key ${KEY.slice(0, 7)}`, `${KEY.slice(7)} / ${encodeURIComponent(KEY)}`];
      // The announced length no longer fits once the value is replaced.
      res.writeHead(401, { "x-echo": `you sent ${KEY}`, "set-cookie": `s=${KEY}`, "content-length": head.length + tail.length });
      res.write(head);
      setTimeout(() => res.end(tail), 20);
    };
    const result = await call("/v1/x");
    expect(result.status).toBe(401);
    expect(result.body).toBe("bad key ***DIENST_KEY*** / ***DIENST_KEY***");
    expect(result.headers["x-echo"]).toBe("you sent ***DIENST_KEY***");
    expect(result.headers["set-cookie"]).toBeUndefined();
    expect(JSON.stringify(result)).not.toContain("Sanddorn");
  });

  it("streams without waiting for the end", async () => {
    let finish!: () => void;
    reply = (res) => {
      res.writeHead(200, { "content-type": "text/event-stream" });
      res.write("data: eins\n\n");
      finish = () => res.end();
    };
    const first = await new Promise<string>((resolve, reject) => {
      const req = request({ host: "127.0.0.1", port, path: "/v1/s", agent: false }, (res) => {
        res.once("data", (chunk: Buffer) => resolve(chunk.toString()));
        res.on("end", () => undefined);
      });
      req.on("error", reject);
      req.end();
    });
    expect(first).toBe("data: eins\n\n");
    finish();
  });

  it("never follows to another target and keeps own redirects local", async () => {
    reply = (res) => void res.writeHead(302, { location: "https://anderswo.example/v1" }).end();
    expect(await call("/v1/x")).toMatchObject({ status: 502, body: expect.stringContaining("another target") as string });
    reply = (res) => void res.writeHead(307, { location: `${upstreamUrl}/v1/neu?a=1` }).end();
    expect((await call("/v1/x")).headers.location).toBe("/v1/neu?a=1");
  });

  it("refuses a packed answer", async () => {
    reply = (res) => void res.writeHead(200, { "content-encoding": "gzip" }).end(gzipSync(KEY));
    const result = await call("/v1/x");
    expect(result.status).toBe(502);
    expect(result.body).not.toContain("Sanddorn");
  });

  it("sends nothing for requests outside the rule", async () => {
    for (const headers of [{ origin: "https://seite.example" }, { "sec-fetch-site": "cross-site" }, { host: "seite.example" }] as Record<string, string>[]) {
      expect((await call("/v1/x", { headers })).status).toBe(403);
    }
    for (const path of ["/v2", "/v1x", "/v1/../admin", "/v1/%2e%2e/admin", "/v1/a%2Fb", "/v1/..;/admin", "//anderswo/v1"]) {
      expect([path, (await call(path)).status]).toEqual([path, 403]);
    }
    const raw = (head: string) =>
      new Promise<string>((resolve) => {
        let text = "";
        const socket = connect(port, "127.0.0.1", () => socket.write(`${head}\r\nHost: 127.0.0.1:${port}\r\nConnection: close\r\n\r\n`));
        socket.on("data", (chunk: Buffer) => (text += chunk));
        socket.on("error", () => undefined);
        socket.on("close", () => resolve(text));
      });
    expect(await raw("GET http://anderswo.example/v1 HTTP/1.1")).toContain("403");
    expect(await raw("CONNECT anderswo.example:443 HTTP/1.1")).toBe("");
    expect(await raw("GET /v1 HTTP/1.1\r\nUpgrade: websocket\r\nConnection: Upgrade")).toBe("");
    expect(seen).toEqual([]);
  });

  it("accepts the rule's own paths", () => {
    const rule = { port: 5, upstream: new URL("https://a.example"), secret: "K", header: "authorization", value: "{secret}", paths: ["/v1", "/alt/"] };
    const host = { host: "localhost:5" };
    for (const path of ["/v1", "/v1/", "/v1/a.b/c..d", "/v1?next=/..", "/alt/x"]) expect([path, refusal(rule, path, host)]).toEqual([path, null]);
    expect(refusal(rule, "/alt", host)).not.toBeNull();
  });

  it("names a missing value and where to enter it, then uses it without restart", async () => {
    await broker.secrets({});
    await expect.poll(async () => (await brokerList(broker.socketPath)).http[0]!.ready).toBe(false);
    const result = await call("/v1/x");
    expect(result.status).toBe(503);
    expect(result.body).toContain("DIENST_KEY");
    expect(result.body).toContain("sudo av-zugang-edit secrets");
    expect(seen).toEqual([]);
    await broker.secrets({ DIENST_KEY: "neu-Sanddorn-1" });
    await expect.poll(async () => (await call("/v1/x")).status).toBe(200);
    expect(seen.at(-1)!.headers.authorization).toBe("Bearer neu-Sanddorn-1");
  });

  it("checks a rule at its check path and repeats nothing the target says", async () => {
    const rule = { port, upstream: upstreamUrl, secret: "DIENST_KEY" };
    await broker.rules({ http: { gut: { ...rule, check: "/v1/ich" }, ohne: { ...rule, port: await freePort() } } });
    reply = (res) => void res.end(KEY);
    expect(await brokerCheck(broker.socketPath)).toEqual([
      { kind: "http", name: "gut", ok: true, detail: "HTTP 200" },
      { kind: "http", name: "ohne", ok: null, detail: 'no "check" path in the rule' },
    ]);
    expect(seen.at(-1)).toMatchObject({ method: "GET", url: "/v1/ich" });
    expect(seen.at(-1)!.headers.authorization).toContain("Bearer ");
    reply = (res) => void res.writeHead(401).end(KEY);
    expect(await brokerCheck(broker.socketPath, "gut")).toEqual([{ kind: "http", name: "gut", ok: false, detail: "HTTP 401" }]);
    await broker.rules({ http: { dienst: { ...rule, paths: ["/v1"] } } });
    reply = (res) => void res.end("ok");
  });

  it("reports an unreachable target and closes the port with its rule", async () => {
    const dead = await freePort();
    await broker.rules({ http: { tot: { port, upstream: `http://127.0.0.1:${dead}`, secret: "DIENST_KEY" } } });
    await expect.poll(async () => (await call("/v1/x").catch(() => ({ body: "" }))).body).toContain("ECONNREFUSED");
    await broker.rules({});
    await expect.poll(() => call("/v1/x").then(() => "offen", (err: NodeJS.ErrnoException) => err.code)).toBe("ECONNREFUSED");
  });
});
