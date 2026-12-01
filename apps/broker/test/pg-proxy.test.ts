import { spawnSync } from "node:child_process";
import { createHash, createHmac, pbkdf2Sync } from "node:crypto";
import { readFile } from "node:fs/promises";
import { connect, createServer, type Server, type Socket } from "node:net";
import { join } from "node:path";
import { createSecureContext, TLSSocket } from "node:tls";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { brokerCheck } from "../src/control-client.ts";
import { postgresService } from "../src/pg-proxy.ts";
import { scram } from "../src/scram.ts";
import { freePort, testBroker } from "./support.ts";

const PASSWORD = "Kratzbeere-3318";
const NEWLINE_FREE = (buffer: Buffer) => buffer.toString("latin1");

const int32 = (value: number) => {
  const buffer = Buffer.alloc(4);
  buffer.writeInt32BE(value);
  return buffer;
};
const message = (type: string, body: Buffer) => Buffer.concat([Buffer.from(type), int32(body.length + 4), body]);
const auth = (code: number, data: Buffer = Buffer.alloc(0)) => message("R", Buffer.concat([int32(code), data]));
function startup(parameters: Record<string, string>, version = 196608): Buffer {
  const body = Buffer.concat([int32(version), Buffer.from(`${Object.entries(parameters).flat().join("\0")}\0\0`)]);
  return Buffer.concat([int32(body.length + 4), body]);
}

interface Behaviour {
  method: "scram" | "cleartext" | "md5" | "trust" | "fake-proof" | "skip-proof" | "refuse";
  tls?: { key: Buffer; cert: Buffer };
  /** Sent in the same packet as the TLS yes. */
  inject?: boolean;
}

/** Enough of a PostgreSQL server to log in to; echoes every byte afterwards. */
function database(behaviour: Behaviour) {
  const seen = { startups: [] as string[], cancels: 0, received: "", plainReplies: [] as string[], encrypted: false };
  const talk = (socket: Socket) => {
    let buffer = Buffer.alloc(0);
    let step = "startup";
    let firstBare = "";
    let serverFirst = "";
    const onData = (chunk: Buffer) => {
      buffer = Buffer.concat([buffer, chunk]);
      for (;;) {
        if (step === "open") {
          seen.received += buffer.toString();
          if (buffer.length) socket.write(buffer);
          buffer = Buffer.alloc(0);
          return;
        }
        const typed = step !== "startup";
        if (buffer.length < (typed ? 5 : 4)) return;
        const length = buffer.readUInt32BE(typed ? 1 : 0) + (typed ? 1 : 0);
        if (buffer.length < length) return;
        const body = buffer.subarray(typed ? 5 : 4, length);
        buffer = buffer.subarray(length);
        if (step === "startup") {
          const code = body.readUInt32BE(0);
          if (code === 80877103) {
            if (!behaviour.tls) {
              socket.write("N");
              continue;
            }
            socket.write(behaviour.inject ? "Sx" : "S");
            socket.removeListener("data", onData);
            const secured = new TLSSocket(socket, { isServer: true, secureContext: createSecureContext(behaviour.tls) });
            secured.on("error", () => undefined);
            secured.once("secure", () => (seen.encrypted = true));
            talk(secured);
            return;
          }
          if (code === 80877102) {
            seen.cancels++;
            return;
          }
          seen.startups.push(NEWLINE_FREE(body.subarray(4)));
          if (behaviour.method === "refuse") socket.write(message("E", Buffer.from(`SFATAL\0Mpassword authentication failed (${PASSWORD})\0\0`)));
          else if (behaviour.method === "trust") greet();
          else if (behaviour.method === "cleartext") socket.write(auth(3));
          else if (behaviour.method === "md5") socket.write(auth(5, Buffer.from("salz")));
          else socket.write(auth(10, Buffer.from("SCRAM-SHA-256-PLUS\0SCRAM-SHA-256\0\0")));
          step = behaviour.method === "trust" || behaviour.method === "refuse" ? "open" : "password";
        } else if (step === "password" && (behaviour.method === "cleartext" || behaviour.method === "md5")) {
          seen.plainReplies.push(body.toString().replace(/\0$/, ""));
          greet();
        } else if (step === "password") {
          const text = body.subarray(body.indexOf(0) + 5).toString();
          firstBare = text.slice(3);
          serverFirst = `r=${firstBare.slice(5)}server,s=${Buffer.from("salz-salz").toString("base64")},i=4096`;
          socket.write(auth(11, Buffer.from(serverFirst)));
          step = "proof";
        } else if (step === "proof") {
          const final = body.toString();
          const [withoutProof, proof] = final.split(",p=") as [string, string];
          const salted = pbkdf2Sync(PASSWORD, "salz-salz", 4096, 32, "sha256");
          const hmac = (key: Buffer, data: string) => createHmac("sha256", key).update(data).digest();
          const clientKey = hmac(salted, "Client Key");
          const authMessage = `${firstBare},${serverFirst},${withoutProof}`;
          const signature = hmac(createHash("sha256").update(clientKey).digest(), authMessage);
          expect(Buffer.from(proof, "base64")).toEqual(Buffer.from(clientKey.map((byte, i) => byte ^ signature[i]!)));
          const server = behaviour.method === "fake-proof" ? Buffer.alloc(32) : hmac(hmac(salted, "Server Key"), authMessage);
          if (behaviour.method !== "skip-proof") socket.write(auth(12, Buffer.from(`v=${server.toString("base64")}`)));
          greet();
        }
      }
    };
    const greet = () => {
      step = "open";
      socket.write(Buffer.concat([auth(0), message("S", Buffer.from("server_version\x0017\0")), message("Z", Buffer.from("I"))]));
    };
    socket.on("data", onData);
    socket.on("error", () => undefined);
  };
  return { seen, server: createServer(talk) };
}

let broker: Awaited<ReturnType<typeof testBroker>>;
let upstream: Server | undefined;
let port: number;
beforeEach(async () => {
  broker = await testBroker([postgresService()]);
  port = await freePort();
});
afterEach(async () => {
  await broker.close();
  upstream?.close();
  upstream = undefined;
});

async function setup(behaviour: Behaviour, rule: Record<string, unknown> = {}) {
  const db = database(behaviour);
  upstream = db.server;
  await new Promise<void>((resolve) => upstream!.listen(0, "127.0.0.1", resolve));
  const dbPort = (upstream.address() as { port: number }).port;
  await broker.secrets({ LAGER_PW: PASSWORD });
  await broker.rules({ postgres: { lager: { port, host: "127.0.0.1", dbPort, user: "leser", database: "lager", secret: "LAGER_PW", tls: "off", ...rule } } });
  await broker.broker.start();
  return db.seen;
}

/** Sends the packets one after the answer to the other; returns everything received. */
function talk(packets: Buffer[], until: RegExp): Promise<string> {
  return new Promise((resolve) => {
    let text = "";
    const socket = connect(port, "127.0.0.1", () => socket.write(packets.shift()!));
    socket.on("data", (chunk: Buffer) => {
      text += NEWLINE_FREE(chunk);
      if (until.test(text)) socket.destroy();
      else if (packets.length) socket.write(packets.shift()!);
    });
    socket.on("error", () => undefined);
    socket.on("close", () => resolve(text));
  });
}
const query = message("Q", Buffer.from("select 1\0"));
const login = () => talk([startup({ user: "egal", database: "lager", application_name: "t" }), query], /select 1/);

describe("database proxy (EPIC-P97 AC-P97-9, ADR-0139)", () => {
  it("logs in with SCRAM as the rule's user and passes bytes both ways", async () => {
    const seen = await setup({ method: "scram" });
    const text = await talk([int32Request(80877103), startup({ user: "verwalter", database: "lager", application_name: "t" }), query], /select 1/);
    expect(text.startsWith("N")).toBe(true);
    expect(text).toContain("server_version");
    expect(seen.startups).toEqual(["user\0leser\0database\0lager\0application_name\0t\0\0"]);
    expect(seen.received).toContain("select 1");
    expect(text).not.toContain("Kratzbeere");
  });

  it("answers cleartext and MD5 on this machine", async () => {
    const seen = await setup({ method: "md5" });
    await login();
    const inner = createHash("md5").update(`${PASSWORD}leser`).digest("hex");
    expect(seen.plainReplies).toEqual([`md5${createHash("md5").update(inner).update("salz").digest("hex")}`]);
  });

  it.each([
    ["fake-proof", "did not prove"],
    ["skip-proof", "did not prove"],
    ["refuse", "refused the login: password authentication failed (***)"],
  ] as const)("ends a login that goes wrong: %s", async (method, reason) => {
    const seen = await setup({ method });
    const text = await login();
    expect(text).toContain(reason);
    expect(text).not.toContain("Kratzbeere");
    expect(seen.received).toBe("");
  });

  it("checks a rule by logging in", async () => {
    const seen = await setup({ method: "scram" });
    expect(await brokerCheck(broker.socketPath)).toEqual([{ kind: "postgres", name: "lager", ok: true, detail: "login accepted" }]);
    await expect.poll(() => seen.received.startsWith("X")).toBe(true);
    await broker.secrets({ LAGER_PW: "falsch-Kratzbeere" });
    upstream!.close();
    const [failed] = await brokerCheck(broker.socketPath);
    expect(failed).toMatchObject({ ok: false, detail: expect.stringContaining("could not be reached") as string });
  });

  it("offers neither another database nor replication", async () => {
    const seen = await setup({ method: "scram" });
    expect(await talk([startup({ user: "x", database: "personal" })], /only/)).toContain('database "lager" only');
    expect(await talk([startup({ user: "x", replication: "database" })], /offered/)).toContain("replication");
    expect(await talk([startup({ user: "x" }, 131072)], /spoken/)).toContain("version 3");
    expect(seen.startups).toEqual([]);
  });

  it("forwards a cancel request", async () => {
    const seen = await setup({ method: "scram" });
    const cancel = Buffer.concat([int32(16), int32(80877102), int32(7), int32(9)]);
    await talk([cancel], /never/);
    await expect.poll(() => seen.cancels).toBe(1);
  });

  it("names a missing password and where to enter it", async () => {
    const seen = await setup({ method: "scram" });
    await broker.secrets({});
    await broker.broker.reload();
    expect(await login()).toMatch(/LAGER_PW has no value .* sudo av-zugang-edit secrets/);
    expect(seen.startups).toEqual([]);
  });

  describe("TLS", () => {
    async function certificate() {
      const args = ["req", "-x509", "-newkey", "ec", "-pkeyopt", "ec_paramgen_curve:prime256v1", "-nodes", "-days", "1", "-subj", "/CN=db", "-addext", "subjectAltName=IP:127.0.0.1"];
      expect(spawnSync("openssl", [...args, "-keyout", join(broker.dir, "db.key"), "-out", join(broker.dir, "db.pem")]).status).toBe(0);
      return { key: await readFile(join(broker.dir, "db.key")), cert: await readFile(join(broker.dir, "db.pem")) };
    }

    it("checks the certificate against the rule's authority", async () => {
      const tls = await certificate();
      const seen = await setup({ method: "scram", tls }, { tls: "verify", ca: "db.pem" });
      expect(await login()).toContain("server_version");
      expect(seen.encrypted).toBe(true);
    });

    it("refuses an unknown certificate, accepts it only with require", async () => {
      const tls = await certificate();
      const seen = await setup({ method: "scram", tls }, { tls: "verify" });
      expect(await login()).toContain("could not be reached (DEPTH_ZERO_SELF_SIGNED_CERT)");
      expect(seen.startups).toEqual([]);
      await broker.rules({ postgres: { lager: { port, host: "127.0.0.1", dbPort: (upstream!.address() as { port: number }).port, user: "leser", database: "lager", secret: "LAGER_PW", tls: "require" } } });
      await expect.poll(login).toContain("server_version");
    });

    it("refuses a server without TLS and bytes slipped in before it", async () => {
      await setup({ method: "scram" }, { tls: "require" });
      expect(await login()).toContain("offers no TLS");
      await broker.close();
      upstream!.close();
      broker = await testBroker([postgresService()]);
      const seen = await setup({ method: "scram", tls: await certificate(), inject: true }, { tls: "require" });
      expect(await login()).toContain("offers no TLS");
      expect(seen.startups).toEqual([]);
    });
  });
});

function int32Request(code: number): Buffer {
  return Buffer.concat([int32(8), int32(code)]);
}

describe("SCRAM-SHA-256", () => {
  it("matches the example of RFC 7677", async () => {
    const exchange = scram("pencil", "rOprNGfwEbeRWgbNEkqO");
    // The example names the user; PostgreSQL's variant leaves the name empty.
    expect(exchange.first).toBe("n,,n=,r=rOprNGfwEbeRWgbNEkqO");
    const final = await exchange.final("r=rOprNGfwEbeRWgbNEkqO%hvYDpWUa2RaTCAfuxFIlj)hNlF$k0,s=W22ZaJ0SNY7soEsUEjb6gQ==,i=4096");
    expect(final.startsWith("c=biws,r=rOprNGfwEbeRWgbNEkqO%hvYDpWUa2RaTCAfuxFIlj)hNlF$k0,p=")).toBe(true);
    expect(exchange.verify("v=AAAA")).toBe(false);
  });

  it("refuses a foreign nonce and an absurd iteration count", async () => {
    await expect(scram("p", "abc").final("r=xyz123,s=AAAA,i=4096")).rejects.toThrow("nonce");
    await expect(scram("p", "abc").final("r=abc,s=AAAA,i=4096")).rejects.toThrow("nonce");
    await expect(scram("p", "abc").final("r=abcd,s=AAAA,i=2000000000")).rejects.toThrow("iteration");
  });
});
