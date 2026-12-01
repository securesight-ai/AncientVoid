/**
 * PostgreSQL: a loopback port per rule. The broker logs in with the rule's user,
 * database and password; once the server accepts, bytes pass both ways. The
 * caller connects without a password and cannot choose another user or database.
 */
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { connect, isIP, type Socket } from "node:net";
import { join } from "node:path";
import { connect as tlsConnect } from "node:tls";
import { chosen, type Service } from "./broker.ts";
import { isLoopback, type BrokerConfig, type PostgresRule } from "./config.ts";
import { scram, type Scram } from "./scram.ts";

const SSL_REQUEST = 80877103;
const GSS_REQUEST = 80877104;
const CANCEL_REQUEST = 80877102;
/** Anything longer during the login is not a login. */
const MAX_MESSAGE = 64 * 1024;
const LOGIN_MS = 30_000;

/** Reads exact amounts from a stream until it is handed over to a pipe. */
function reader(stream: Socket) {
  let pending: Buffer = Buffer.alloc(0);
  let wake: (() => void) | undefined;
  let over: Error | undefined;
  const onData = (chunk: Buffer) => {
    pending = Buffer.concat([pending, chunk]);
    if (pending.length > 4 * MAX_MESSAGE) stream.pause();
    wake?.();
  };
  const onEnd = (err?: unknown) => {
    over ??= err instanceof Error ? err : new Error("connection closed");
    wake?.();
  };
  stream.on("data", onData).once("error", onEnd).once("close", onEnd);
  stream.resume();
  return {
    async read(length: number): Promise<Buffer> {
      while (pending.length < length) {
        if (over) throw over;
        stream.resume();
        await new Promise<void>((resolve) => (wake = resolve));
      }
      const part = pending.subarray(0, length);
      pending = pending.subarray(length);
      return part;
    },
    buffered: () => pending.length,
    release(): Buffer {
      stream.pause();
      stream.removeListener("data", onData).removeListener("close", onEnd);
      return pending;
    },
  };
}
type Reader = ReturnType<typeof reader>;

function message(type: string, body: Buffer): Buffer {
  const head = Buffer.alloc(5);
  head.write(type, 0);
  head.writeUInt32BE(body.length + 4, 1);
  return Buffer.concat([head, body]);
}
const int32 = (...values: number[]) => {
  const buffer = Buffer.alloc(4 * values.length);
  values.forEach((value, index) => buffer.writeInt32BE(value, 4 * index));
  return buffer;
};
const cstring = (text: string) => Buffer.from(`${text}\0`);

function failure(text: string): Buffer {
  return message("E", Buffer.concat([cstring("SFATAL"), cstring("VFATAL"), cstring("C28000"), cstring(`Mav-zugang: ${text}`), Buffer.from([0])]));
}

/** A message without a type byte: length, then body. */
async function untyped(from: Reader): Promise<Buffer> {
  const length = (await from.read(4)).readUInt32BE(0);
  if (length < 8 || length > MAX_MESSAGE) throw new Error("not a PostgreSQL client");
  return from.read(length - 4);
}
async function typed(from: Reader): Promise<{ type: string; body: Buffer }> {
  const head = await from.read(5);
  const length = head.readUInt32BE(1);
  if (length < 4 || length > MAX_MESSAGE) throw new Error("the server sent something unexpected");
  return { type: String.fromCharCode(head[0]!), body: await from.read(length - 4) };
}

function startupParameters(body: Buffer): Map<string, string> {
  const parts = body.subarray(4).toString().split("\0");
  const result = new Map<string, string>();
  for (let at = 0; at + 1 < parts.length && parts[at] !== ""; at += 2) result.set(parts[at]!, parts[at + 1]!);
  return result;
}

/** The caller's startup message with the rule's user and database. */
function startupFor(rule: PostgresRule, body: Buffer): Buffer {
  const parameters = startupParameters(body);
  if (parameters.has("replication")) throw new Refusal("replication connections are not offered");
  const wanted = parameters.get("database");
  if (wanted !== undefined && wanted !== rule.database) throw new Refusal(`this rule gives access to database "${rule.database}" only`);
  parameters.set("user", rule.user);
  parameters.set("database", rule.database);
  const rest = Buffer.concat([body.subarray(0, 4), ...[...parameters].flatMap(([key, value]) => [cstring(key), cstring(value)]), Buffer.from([0])]);
  return Buffer.concat([int32(rest.length + 4), rest]);
}

/** A reason that is meant for the caller. */
class Refusal extends Error {}

async function open(rule: PostgresRule, config: BrokerConfig, opened: Socket[]): Promise<Socket> {
  // A late second error must end this connection, not the service.
  const plain = connect(rule.dbPort, rule.host.replace(/^\[|\]$/g, "")).on("error", () => undefined);
  opened.push(plain);
  await new Promise<void>((resolve, reject) => plain.once("connect", resolve).once("error", reject));
  if (rule.tls === "off") return plain;
  const from = reader(plain);
  plain.write(int32(8, SSL_REQUEST));
  const answer = await from.read(1);
  // Bytes sent along with the answer were not encrypted by the server.
  if (answer[0] !== 0x53 || from.buffered() > 0) throw new Refusal('the database server offers no TLS (rule field "tls")');
  from.release();
  const ca = rule.ca === undefined ? undefined : await readFile(join(config.directory, rule.ca));
  const host = rule.host.replace(/^\[|\]$/g, "");
  const secured = tlsConnect({ socket: plain, host, ...(isIP(host) ? {} : { servername: host }), ...(ca === undefined ? {} : { ca }), rejectUnauthorized: rule.tls === "verify" });
  secured.on("error", () => undefined);
  opened.push(secured);
  await new Promise<void>((resolve, reject) => secured.once("secureConnect", resolve).once("error", reject));
  return secured;
}

/** Answers the server until it accepts; returns what the caller still has to be told. */
async function login(rule: PostgresRule, password: string, server: Socket, from: Reader): Promise<Buffer[]> {
  // A password as such (or as MD5) only goes over a checked or local connection.
  const plainAllowed = rule.tls === "verify" || isLoopback(rule.host);
  const forCaller: Buffer[] = [];
  let exchange: Scram | undefined;
  let proven = false;
  for (;;) {
    const { type, body } = await typed(from);
    if (type === "v") {
      forCaller.push(message(type, body));
      continue;
    }
    if (type === "E") {
      const text = body.toString().split("\0").find((field) => field.startsWith("M"))?.slice(1) ?? "login failed";
      throw new Refusal(`the database refused the login: ${text.split(password).join("***")}`);
    }
    if (type !== "R" || body.length < 4) throw new Error("the server sent something unexpected");
    const code = body.readUInt32BE(0);
    const data = body.subarray(4);
    if (code === 0) {
      if (exchange && !proven) throw new Refusal("the server did not prove that it knows the password");
      return forCaller;
    }
    if (code === 3 || code === 5) {
      if (!plainAllowed || exchange) throw new Refusal('the server wants the password in a weak form; use "tls": "verify" or SCRAM');
      const md5 = (input: Buffer) => createHash("md5").update(input).digest("hex");
      const reply = code === 3 ? password : `md5${md5(Buffer.concat([Buffer.from(md5(Buffer.from(password + rule.user))), data.subarray(0, 4)]))}`;
      server.write(message("p", cstring(reply)));
    } else if (code === 10) {
      if (!data.toString().split("\0").includes("SCRAM-SHA-256")) throw new Refusal("the server offers no SCRAM-SHA-256");
      exchange = scram(password);
      server.write(message("p", Buffer.concat([cstring("SCRAM-SHA-256"), int32(Buffer.byteLength(exchange.first)), Buffer.from(exchange.first)])));
    } else if (code === 11 && exchange) {
      server.write(message("p", Buffer.from(await exchange.final(data.toString()))));
    } else if (code === 12 && exchange) {
      if (!exchange.verify(data.toString())) throw new Refusal("the server did not prove that it knows the password");
      proven = true;
    } else {
      throw new Refusal(`the server asks for a login method that is not offered (${code})`);
    }
  }
}

async function serve(rule: PostgresRule, current: () => BrokerConfig, client: Socket, opened: Socket[]): Promise<void> {
  const fromClient = reader(client);
  let body = await untyped(fromClient);
  // No encryption on loopback: the caller is told so and carries on.
  while (body.length === 4 && [SSL_REQUEST, GSS_REQUEST].includes(body.readUInt32BE(0))) {
    client.write("N");
    body = await untyped(fromClient);
  }
  const config = current();
  if (body.readUInt32BE(0) === CANCEL_REQUEST) {
    const server = await open(rule, config, opened);
    server.end(Buffer.concat([int32(body.length + 4), body]));
    client.end();
    return;
  }
  if (body.readUInt16BE(0) !== 3) throw new Refusal("only protocol version 3 is spoken");
  const startup = startupFor(rule, body);
  const password = config.secrets.get(rule.secret);
  if (password === undefined) throw new Refusal(`${rule.secret} has no value — enter it with: sudo av-zugang-edit secrets`);
  const server = await open(rule, config, opened);
  const fromServer = reader(server);
  server.write(startup);
  const forCaller = await login(rule, password, server, fromServer);
  client.setTimeout(0);
  client.write(Buffer.concat([...forCaller, message("R", int32(0))]));
  const [early, behind] = [fromClient.release(), fromServer.release()];
  if (early.length) server.write(early);
  if (behind.length) client.write(behind);
  server.on("close", () => client.destroy());
  client.on("close", () => server.destroy());
  server.on("error", () => client.destroy());
  client.pipe(server);
  server.pipe(client);
  client.resume();
  server.resume();
}

function accept(rule: PostgresRule, current: () => BrokerConfig, client: Socket): void {
  const opened: Socket[] = [];
  const end = () => {
    for (const socket of opened) socket.destroy();
  };
  client.setTimeout(LOGIN_MS, () => client.destroy());
  client.once("close", end);
  serve(rule, current, client, opened).catch((err: NodeJS.ErrnoException) => {
    const text = err instanceof Refusal ? err.message : `the database could not be reached (${err.code ?? err.message})`;
    if (!client.destroyed) client.end(failure(text));
    end();
  });
}

/** Logs in as the rule says and leaves again. */
async function tryRule(rule: PostgresRule, config: BrokerConfig): Promise<{ ok: boolean; detail: string }> {
  const password = config.secrets.get(rule.secret);
  if (password === undefined) return { ok: false, detail: `${rule.secret} has no value` };
  const opened: Socket[] = [];
  const timer = setTimeout(() => {
    for (const socket of opened) socket.destroy();
  }, 15_000);
  try {
    const server = await open(rule, config, opened);
    const from = reader(server);
    const parameters = Buffer.concat([int32(196608), cstring("user"), cstring(rule.user), cstring("database"), cstring(rule.database), Buffer.from([0])]);
    server.write(Buffer.concat([int32(parameters.length + 4), parameters]));
    await login(rule, password, server, from);
    server.end(message("X", Buffer.alloc(0)));
    return { ok: true, detail: "login accepted" };
  } catch (err) {
    const { code, message: text } = err as NodeJS.ErrnoException;
    return { ok: false, detail: err instanceof Refusal ? err.message : `the database could not be reached (${code ?? text})` };
  } finally {
    clearTimeout(timer);
    for (const socket of opened) socket.destroy();
  }
}

export function postgresService(): Service {
  return {
    check: async (config, name) => {
      const results = [];
      for (const [key, rule] of chosen(config.rules.postgres, name)) results.push({ kind: "postgres" as const, name: key, ...(await tryRule(rule, config)) });
      return results;
    },
    listeners: (current, config) =>
      [...config.rules.postgres].map(([name, rule]) => ({
        key: `postgres.${name}`,
        port: rule.port,
        signature: JSON.stringify(rule),
        accept: (socket) => accept(rule, current, socket),
      })),
    describe: (config, listening) => ({
      postgres: [...config.rules.postgres].map(([name, rule]) => ({
        name,
        url: `postgresql://${encodeURIComponent(rule.user)}@127.0.0.1:${rule.port}/${encodeURIComponent(rule.database)}?sslmode=disable`,
        secret: rule.secret,
        ready: config.secrets.has(rule.secret) && listening(`postgres.${name}`),
      })),
    }),
  };
}
