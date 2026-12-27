import { createServer, type Server } from "node:net";
import type { BrokerList } from "@ancientvoid/broker/client";

export interface FakeBroker {
  /** Listens on the control socket the test hub is configured with. */
  listen(): Promise<void>;
  /** What the broker answers to `list` from now on. */
  set(next: Partial<BrokerList>): void;
  close(): Promise<void>;
}

/**
 * EPIC-P124 T124.5: the broker's control socket as the hub expects it — one JSON request line, one
 * JSON answer line. The real broker runs under its own account; here the answers are whatever the
 * test says, so the hub's view of the entry origin and the rules can be switched mid-test.
 */
export function fakeBroker(socket: string, start: BrokerList): FakeBroker {
  let list = start;
  let server: Server | undefined;
  return {
    listen: () =>
      new Promise((resolve, reject) => {
        server = createServer((client) => {
          let buffer = "";
          client.on("data", (chunk: Buffer) => {
            buffer += chunk.toString();
            const end = buffer.indexOf("\n");
            if (end < 0) return;
            const request = JSON.parse(buffer.slice(0, end)) as { op: string; name?: string };
            buffer = buffer.slice(end + 1);
            const answer =
              request.op === "check"
                ? { ok: true, results: list.http.filter((rule) => request.name === undefined || rule.name === request.name).map((rule) => ({ kind: "http", name: rule.name, ok: rule.ready, detail: rule.ready ? "HTTP 200" : "not in force" })) }
                : { ok: true, ...list };
            client.end(`${JSON.stringify(answer)}\n`);
          });
        });
        server.once("error", reject);
        server.listen(socket, () => resolve());
      }),
    set(next) {
      list = { ...list, ...next };
    },
    close: () => new Promise((resolve) => (server ? server.close(() => resolve()) : resolve())),
  };
}

/** A broker that knows nothing but an entry origin — what a freshly set up machine looks like. */
export function brokerWithEntry(entry: { origin: string; ready: boolean; hubOrigin: string } | null, http: BrokerList["http"] = []): BrokerList {
  return {
    secretsPath: "/etc/ancientvoid-broker/secrets.env",
    rulesPath: "/etc/ancientvoid-broker/rules.json",
    names: [],
    http,
    postgres: [],
    ssh: [],
    sudo: [],
    device: http.map((rule) => rule.name),
    entry,
    problems: [],
    warnings: [],
  };
}
