/**
 * The broker: reads its configuration, keeps the loopback listeners the rules
 * ask for and answers the control socket. What a rule can do lives in a
 * Service; none of them ever returns a value.
 */
import { chmod, readFile, rm, stat } from "node:fs/promises";
import { createServer, type Server, type Socket } from "node:net";
import { readConfig, rulesFile, secretsFile, type BrokerConfig } from "./config.ts";
import type { BrokerList, CheckResult } from "./control-client.ts";
import { entryState } from "./entry-origin.ts";
import { peerUid } from "./peer.ts";

const MAX_REQUEST = 64 * 1024;

export interface Listener {
  /** `kind.name`, unique. */
  key: string;
  port: number;
  /** A change here restarts the listener; secrets are read per connection. */
  signature: string;
  accept(socket: Socket): void;
}

interface Operation {
  config: BrokerConfig;
  body: Record<string, unknown>;
  socket: Socket;
  /** Bytes that arrived behind the request line. */
  rest: Buffer;
}

export interface Service {
  listeners?(current: () => BrokerConfig, config: BrokerConfig): Listener[];
  /** Control socket operations; each writes its own answer line. */
  operations?: Record<string, (operation: Operation) => Promise<void>>;
  describe?(config: BrokerConfig, listening: (key: string) => boolean): Partial<BrokerList> | Promise<Partial<BrokerList>>;
  /** Tries the rules of this kind, all of them or the named one. */
  check?(config: BrokerConfig, name?: string): Promise<CheckResult[]>;
}

export interface BrokerOptions {
  configDir: string;
  socketPath: string;
  /** Accounts that may use the loopback listeners. */
  allowUids: number[];
  services?: Service[];
  log?: (line: string) => void;
  pollMs?: number;
  groupFile?: string;
  passwdFile?: string;
}

/** The rules of one kind that a check asks for. */
export function chosen<T>(rules: Map<string, T>, name?: string): [string, T][] {
  return [...rules].filter(([key]) => name === undefined || key === name);
}

export function answer(socket: Socket, body: object): void {
  socket.write(`${JSON.stringify(body)}\n`);
}

export function refuse(socket: Socket, error: string): void {
  socket.end(`${JSON.stringify({ ok: false, error })}\n`);
}

export class Broker {
  private readonly options: BrokerOptions;
  private config!: BrokerConfig;
  private control: Server | undefined;
  private readonly open = new Map<string, { server: Server; signature: string; accepted: Set<Socket> }>();
  private listenProblems: string[] = [];
  private readonly sockets = new Set<Socket>();
  private timer: NodeJS.Timeout | undefined;
  private signature = "";
  private loading: Promise<void> = Promise.resolve();

  constructor(options: BrokerOptions) {
    this.options = options;
  }

  async start(): Promise<void> {
    await this.reload();
    await rm(this.options.socketPath, { force: true });
    const control = createServer((socket) => this.serve(socket));
    await new Promise<void>((resolve, reject) => {
      control.once("error", reject);
      control.listen(this.options.socketPath, resolve);
    });
    // Who may connect is decided by the directory's access list; see install.sh.
    await chmod(this.options.socketPath, 0o660);
    this.control = control;
    this.timer = setInterval(() => void this.reload().catch((err) => this.log(`reload failed: ${String(err)}`)), this.options.pollMs ?? 2_000);
    this.timer.unref();
  }

  async stop(): Promise<void> {
    clearInterval(this.timer);
    await this.loading.catch(() => undefined);
    for (const socket of this.sockets) socket.destroy();
    const servers = [...this.open.values()].map((entry) => entry.server);
    if (this.control) servers.push(this.control);
    this.open.clear();
    await Promise.all(servers.map((server) => new Promise((resolve) => server.close(resolve))));
  }

  /** Reads the files again when they changed and adjusts the listeners. */
  reload(): Promise<void> {
    this.loading = this.loading.catch(() => undefined).then(() => this.load());
    return this.loading;
  }

  private async load(): Promise<void> {
    const marks = await Promise.all(
      [this.options.configDir + "/mobile", secretsFile(this.options.configDir), rulesFile(this.options.configDir)].map((path) =>
        stat(path).then((s) => `${s.mtimeMs}:${s.size}:${s.ino}`, () => "-"),
      ),
    );
    // A listener that could not start is tried again.
    if (marks.join() === this.signature && this.listenProblems.length === 0) return;
    this.signature = marks.join();
    this.config = await readConfig(this.options.configDir);
    const wanted = new Map<string, Listener>();
    for (const service of this.options.services ?? []) {
      for (const listener of service.listeners?.(() => this.config, this.config) ?? []) wanted.set(listener.key, listener);
    }
    for (const [key, entry] of this.open) {
      if (wanted.get(key)?.signature === entry.signature) continue;
      this.open.delete(key);
      entry.server.close();
      for (const socket of entry.accepted) socket.destroy();
    }
    const problems: string[] = [];
    for (const [key, listener] of wanted) {
      if (this.open.has(key)) continue;
      const accepted = new Set<Socket>();
      const server = createServer({ pauseOnConnect: true }, (socket) => {
        accepted.add(socket);
        socket.once("close", () => accepted.delete(socket));
        void this.admit(socket, listener);
      });
      try {
        await new Promise<void>((resolve, reject) => {
          server.once("error", reject);
          server.listen(listener.port, "127.0.0.1", resolve);
        });
        this.open.set(key, { server, signature: listener.signature, accepted });
      } catch (err) {
        problems.push(`${key}: Port ${listener.port} nicht nutzbar (${(err as NodeJS.ErrnoException).code ?? "?"})`);
      }
    }
    this.listenProblems = problems;
  }

  private track(socket: Socket): void {
    this.sockets.add(socket);
    socket.on("error", () => socket.destroy());
    socket.once("close", () => this.sockets.delete(socket));
  }

  private async admit(socket: Socket, listener: Listener): Promise<void> {
    this.track(socket);
    const uid = await peerUid(socket);
    if (uid === null || !this.options.allowUids.includes(uid)) {
      this.log(`${listener.key}: refused account ${uid ?? "unknown"}`);
      socket.destroy();
      return;
    }
    listener.accept(socket);
    socket.resume();
  }

  private serve(socket: Socket): void {
    this.track(socket);
    let buffer = Buffer.alloc(0);
    // A connection that never asks anything does not stay.
    socket.setTimeout(10_000, () => socket.destroy());
    const onData = (chunk: Buffer) => {
      buffer = Buffer.concat([buffer, chunk]);
      const end = buffer.indexOf(10);
      if (end < 0) {
        if (buffer.length > MAX_REQUEST) refuse(socket, "request too large");
        return;
      }
      socket.removeListener("data", onData);
      socket.pause();
      socket.setTimeout(0);
      void this.dispatch(socket, buffer.subarray(0, end).toString(), buffer.subarray(end + 1)).catch((err) => {
        // Only the kind of error: a message may quote what it was given.
        this.log(`operation failed: ${(err as NodeJS.ErrnoException).code ?? (err as Error).name}`);
        refuse(socket, "operation failed");
      });
    };
    socket.on("data", onData);
  }

  private async dispatch(socket: Socket, line: string, rest: Buffer): Promise<void> {
    let body: Record<string, unknown>;
    try {
      body = JSON.parse(line) as Record<string, unknown>;
    } catch {
      return refuse(socket, "not JSON");
    }
    await this.reload();
    if (body.op === "list") {
      socket.end(`${JSON.stringify({ ok: true, ...(await this.list()) })}\n`);
      return;
    }
    if (body.op === "check") {
      const name = typeof body.name === "string" ? body.name : undefined;
      const results: CheckResult[] = [];
      // One after the other: a check logs in, and servers count attempts.
      for (const service of this.options.services ?? []) results.push(...((await service.check?.(this.config, name)) ?? []));
      socket.end(`${JSON.stringify({ ok: true, results })}\n`);
      return;
    }
    const operation = (this.options.services ?? []).map((s) => s.operations?.[String(body.op)]).find(Boolean);
    if (!operation) return refuse(socket, "unknown operation");
    await operation({ config: this.config, body, socket, rest });
  }

  async list(): Promise<BrokerList> {
    const entry = await entryState(this.options.configDir);
    const result: BrokerList = {
      secretsPath: secretsFile(this.options.configDir),
      rulesPath: rulesFile(this.options.configDir),
      names: [...this.config.secrets.keys()].sort(),
      http: [],
      postgres: [],
      ssh: [],
      sudo: [],
      device: [...this.config.device],
      entry: entry === null || "problem" in entry ? null : entry,
      problems: [...this.config.problems, ...this.config.deviceNotes, ...this.listenProblems, ...(entry !== null && "problem" in entry ? [entry.problem] : [])],
      warnings: (await this.dockerMember()) ? ["docker_group"] : [],
    };
    for (const service of this.options.services ?? []) Object.assign(result, (await service.describe?.(this.config, (key) => this.open.has(key))) ?? {});
    return result;
  }

  /** Whoever may use docker is root in effect and can read every file here. */
  private async dockerMember(): Promise<boolean> {
    const read = (path: string) => readFile(path, "utf8").catch(() => "");
    const groups = (await read(this.options.groupFile ?? "/etc/group")).split("\n").map((line) => line.split(":"));
    const docker = groups.find((columns) => columns[0] === "docker");
    if (!docker) return false;
    const users = (await read(this.options.passwdFile ?? "/etc/passwd")).split("\n").map((line) => line.split(":"));
    const members = new Set((docker[3] ?? "").split(",").filter(Boolean));
    return users.some((user) => this.options.allowUids.includes(Number(user[2])) && (members.has(user[0]!) || user[3] === docker[2]));
  }

  private log(line: string): void {
    this.options.log?.(line);
  }
}
