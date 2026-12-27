/** Talking to the broker's control socket: one JSON request line, one JSON answer line. */
import { connect, type Socket } from "node:net";
import type { EntryOrigin } from "./entry-origin.ts";

export const DEFAULT_SOCKET = "/run/ancientvoid-broker/control.sock";
export const DEFAULT_CONFIG_DIR = "/etc/ancientvoid-broker";

export interface BrokerList {
  secretsPath: string;
  rulesPath: string;
  /** Entry names with a value. */
  names: string[];
  http: { name: string; url: string; secret: string; ready: boolean }[];
  postgres: { name: string; url: string; secret: string; ready: boolean }[];
  /** `secret`: the entry used as password or passphrase, if any. */
  ssh: { name: string; target: string; ready: boolean; secret?: string }[];
  /** `ready`: apply.sh has put the rule into force. */
  sudo: { name: string; command: string; ready: boolean }[];
  /** EPIC-P124: API rules in force that a device added, by name. */
  device: string[];
  /** EPIC-P124 T124.3: the entry origin when it is set up; `ready` when something answers there. */
  entry: EntryOrigin | null;
  problems: string[];
  /** "docker_group": an allowed account is root-equivalent and could read everything. */
  warnings: string[];
}

/** What `check` found out about one rule; `detail` never holds a value. */
export interface CheckResult {
  kind: "http" | "postgres" | "ssh" | "sudo";
  name: string;
  /** null: the rule has nothing that could be tried. */
  ok: boolean | null;
  detail: string;
}

export interface BrokerAnswer {
  socket: Socket;
  head: Record<string, unknown> & { ok: boolean; error?: string };
  /** Bytes that arrived behind the answer line. */
  rest: Buffer;
}

export function request(path: string, body: object, timeoutMs = 10_000): Promise<BrokerAnswer> {
  return new Promise((resolve, reject) => {
    const socket = connect(path);
    let buffer = Buffer.alloc(0);
    const fail = (err: Error) => {
      socket.destroy();
      reject(err);
    };
    const timer = setTimeout(() => fail(new Error("broker did not answer in time")), timeoutMs);
    const onData = (chunk: Buffer) => {
      buffer = Buffer.concat([buffer, chunk]);
      const end = buffer.indexOf(10);
      if (end < 0) return;
      clearTimeout(timer);
      socket.removeListener("data", onData);
      socket.pause();
      try {
        resolve({ socket, head: JSON.parse(buffer.subarray(0, end).toString()) as BrokerAnswer["head"], rest: buffer.subarray(end + 1) });
      } catch {
        fail(new Error("broker answered garbage"));
      }
    };
    socket.on("data", onData);
    socket.once("error", (err) => {
      clearTimeout(timer);
      fail(err);
    });
    socket.once("close", () => {
      clearTimeout(timer);
      reject(new Error("broker closed the connection"));
    });
    socket.once("connect", () => socket.write(`${JSON.stringify(body)}\n`));
  });
}

export async function brokerList(path = DEFAULT_SOCKET, timeoutMs = 5_000): Promise<BrokerList> {
  const answer = await request(path, { op: "list" }, timeoutMs);
  answer.socket.destroy();
  if (!answer.head.ok) throw new Error(answer.head.error ?? "broker refused");
  return answer.head as unknown as BrokerList;
}

/** Tries every rule (or the named one) against its target. */
export async function brokerCheck(path = DEFAULT_SOCKET, name?: string, timeoutMs = 180_000): Promise<CheckResult[]> {
  const answer = await request(path, { op: "check", ...(name === undefined ? {} : { name }) }, timeoutMs);
  answer.socket.destroy();
  if (!answer.head.ok) throw new Error(answer.head.error ?? "broker refused");
  return answer.head.results as CheckResult[];
}
