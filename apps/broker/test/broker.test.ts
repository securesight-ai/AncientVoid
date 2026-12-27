import { chmod, mkdir, mkdtemp, rm, utimes, writeFile } from "node:fs/promises";
import { connect, createServer, type Socket } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Broker, answer, type BrokerOptions, type Service } from "../src/broker.ts";
import { DEVICE_RULE_PORTS } from "../src/config.ts";
import { brokerList, request } from "../src/control-client.ts";
import { uidFromTable } from "../src/peer.ts";

const uid = process.getuid!();
let dir: string;
let broker: Broker | undefined;

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "p97-broker-"));
});
afterEach(async () => {
  await broker?.stop();
  broker = undefined;
  await rm(dir, { recursive: true, force: true });
});

async function freePort(): Promise<number> {
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as { port: number };
  await new Promise((resolve) => server.close(resolve));
  return port;
}

/** A rule kind for the test: greets whoever connects to an http rule's port. */
const greeting: Service = {
  listeners: (current, config) =>
    [...config.rules.http].map(([name, rule]) => ({
      key: `http.${name}`,
      port: rule.port,
      signature: String(rule.port),
      accept: (socket: Socket) => void socket.end(`hallo ${current().secrets.size}`),
    })),
  operations: {
    echo: async ({ socket, rest }) => {
      answer(socket, { ok: true });
      socket.write(rest);
      socket.pipe(socket);
      socket.resume();
    },
    boom: async () => {
      throw new Error("kaputt Kornelkirsche");
    },
  },
};

async function start(rules: object, extra: Partial<BrokerOptions> = {}): Promise<string> {
  await writeFile(join(dir, "secrets.env"), "EINS=Kornelkirsche-12\n");
  await writeFile(join(dir, "rules.json"), JSON.stringify(rules));
  const socketPath = join(dir, "control.sock");
  broker = new Broker({ configDir: dir, socketPath, allowUids: [uid], services: [greeting], pollMs: 30, ...extra });
  await broker.start();
  return socketPath;
}

const read = (port: number) =>
  new Promise<string>((resolve) => {
    let text = "";
    const socket = connect(port, "127.0.0.1");
    socket.on("data", (chunk: Buffer) => (text += chunk));
    socket.on("error", () => undefined);
    socket.on("close", () => resolve(text));
  });

const rule = (port: number) => ({ http: { gruss: { port, upstream: "https://example.org", secret: "EINS" } } });

/** The first free port of the device range (EPIC-P124): only there may a device rule listen. */
async function freeDevicePort(): Promise<number> {
  for (let port = DEVICE_RULE_PORTS.first; port <= DEVICE_RULE_PORTS.last; port += 1) {
    const free = await new Promise<boolean>((resolve) => {
      const server = createServer();
      server.once("error", () => resolve(false));
      server.listen(port, "127.0.0.1", () => server.close(() => resolve(true)));
    });
    if (free) return port;
  }
  throw new Error("no free port in the device range");
}
const later = (path: string) => utimes(path, new Date(), new Date(Date.now() + 5000));

describe("broker (EPIC-P97, ADR-0139)", () => {
  it("lists names and paths, never a value", async () => {
    const socketPath = await start({});
    const list = await brokerList(socketPath);
    expect(list).toMatchObject({ secretsPath: join(dir, "secrets.env"), names: ["EINS"], problems: [] });
    expect(JSON.stringify(list)).not.toContain("Kornelkirsche");
  });

  it("serves a rule's port to the allowed account only", async () => {
    const port = await freePort();
    await start(rule(port));
    expect(await read(port)).toBe("hallo 1");
    await broker!.stop();
    const refused: string[] = [];
    await start(rule(port), { allowUids: [uid + 1], log: (line) => refused.push(line) });
    expect(await read(port)).toBe("");
    expect(refused).toEqual([`http.gruss: refused account ${uid}`]);
  });

  it("follows changed rules without a restart and names a port in use", async () => {
    const [first, second] = [await freePort(), await freePort()];
    const socketPath = await start(rule(first));
    await writeFile(join(dir, "rules.json"), JSON.stringify(rule(second)));
    await utimes(join(dir, "rules.json"), new Date(), new Date(Date.now() + 5000));
    await expect.poll(() => read(second)).toBe("hallo 1");
    expect(await read(first)).toBe("");

    const taken = createServer();
    await new Promise<void>((resolve) => taken.listen(first, "127.0.0.1", resolve));
    await writeFile(join(dir, "rules.json"), JSON.stringify(rule(first)));
    await utimes(join(dir, "rules.json"), new Date(), new Date(Date.now() + 9000));
    await expect.poll(async () => (await brokerList(socketPath)).problems).toEqual([`http.gruss: Port ${first} nicht nutzbar (EADDRINUSE)`]);
    await new Promise((resolve) => taken.close(resolve));
    await expect.poll(async () => (await brokerList(socketPath)).problems).toEqual([]);
  });

  it("EPIC-P124 (ADR-0166): a device rule is served like one of rules.json, named in the list, and loses to rules.json", async () => {
    const port = await freeDevicePort();
    const socketPath = await start({});
    await mkdir(join(dir, "mobile"));
    const device = (name: string) => join(dir, "mobile", `rule-${name}.json`);
    await writeFile(device("geraet"), JSON.stringify({ reason: "Test", rule: { port, upstream: "https://example.org", secret: "EINS" } }));
    await writeFile(device("kaputt"), JSON.stringify({ rule: { port, upstream: "https://example.org", secret: "EINS", extra: 1 } }));
    await later(join(dir, "mobile"));
    await expect.poll(() => read(port)).toBe("hallo 1");
    const list = await brokerList(socketPath);
    expect(list.device).toEqual(["geraet"]);
    expect(list.problems).toEqual(["mobile/rule-kaputt.json: unbekannte Felder: extra"]);
    // The rule of rules.json takes over the name; the device rule is reported as superseded.
    await writeFile(join(dir, "rules.json"), JSON.stringify({ http: { geraet: { port, upstream: "https://example.org", secret: "EINS" } } }));
    await later(join(dir, "rules.json"));
    await expect.poll(async () => (await brokerList(socketPath)).device).toEqual([]);
    expect((await brokerList(socketPath)).problems).toEqual(["mobile/rule-geraet.json: überholt, rules.json gewinnt", "mobile/rule-kaputt.json: unbekannte Felder: extra"]);
    expect(await read(port)).toBe("hallo 1");
  });

  it("EPIC-P124 T124.3: the list names the entry origin and whether something answers there", async () => {
    const socketPath = await start({});
    expect((await brokerList(socketPath)).entry).toBeNull();
    const port = await freePort();
    await writeFile(join(dir, "entry.conf"), `AV_ENTRY_ORIGIN=https://127.0.0.1:${port}\nAV_HUB_ORIGIN=https://hub.example.org\n`);
    expect((await brokerList(socketPath)).entry).toEqual({ origin: `https://127.0.0.1:${port}`, hubOrigin: "https://hub.example.org", ready: false });
    const listener = createServer();
    await new Promise<void>((resolve) => listener.listen(port, "127.0.0.1", resolve));
    try {
      expect((await brokerList(socketPath)).entry).toMatchObject({ origin: `https://127.0.0.1:${port}`, hubOrigin: "https://hub.example.org", ready: true });
    } finally {
      await new Promise<void>((resolve) => listener.close(() => resolve()));
    }
    // A file nobody can read a meaning from is a problem in the list, not silence.
    await writeFile(join(dir, "entry.conf"), "AV_ENTRY_ORIGIN=kaputt\n");
    const broken = await brokerList(socketPath);
    expect(broken.entry).toBeNull();
    expect(broken.problems).toEqual([expect.stringContaining("entry.conf")]);
  });

  it("answers unknown, broken and failing requests without detail", async () => {
    const logged: string[] = [];
    const socketPath = await start({}, { log: (line) => logged.push(line) });
    for (const [body, error] of [[{ op: "lies" }, "unknown operation"], [{ op: "boom" }, "operation failed"]] as const) {
      const reply = await request(socketPath, body);
      expect(reply.head).toEqual({ ok: false, error });
      reply.socket.destroy();
    }
    expect(logged.join()).toContain("operation failed");
  });

  it("hands bytes behind the request line to the operation", async () => {
    const socketPath = await start({});
    const socket = connect(socketPath);
    let text = "";
    socket.on("data", (chunk: Buffer) => (text += chunk));
    socket.write('{"op":"echo"}\nschon-da ');
    await expect.poll(() => text).toBe('{"ok":true}\nschon-da ');
    socket.write("danach");
    await expect.poll(() => text).toContain("danach");
    socket.destroy();
  });

  it("warns when an allowed account is in the docker group", async () => {
    await writeFile(join(dir, "group"), "root:x:0:\ndocker:x:970:nutzer\n");
    await writeFile(join(dir, "passwd"), `nutzer:x:${uid}:1000::/home/nutzer:/bin/sh\n`);
    const files = { groupFile: join(dir, "group"), passwdFile: join(dir, "passwd") };
    expect((await brokerList(await start({}, files))).warnings).toEqual(["docker_group"]);
    await broker!.stop();
    await writeFile(join(dir, "group"), "docker:x:970:anderer\n");
    expect((await brokerList(await start({}, files))).warnings).toEqual([]);
  });

  it("keeps the control socket closed to others", async () => {
    await chmod(dir, 0o700);
    const socketPath = await start({});
    const { mode } = await import("node:fs/promises").then((fs) => fs.stat(socketPath));
    expect(mode & 0o007).toBe(0);
  });
});

describe("peer account from /proc/net/tcp", () => {
  const head = "  sl  local_address rem_address   st tx_queue rx_queue tr tm->when retrnsmt   uid\n";
  const line = (local: string, remote: string, account: number) => `   0: ${local} ${remote} 01 00000000:00000000 00:00000000 00000000  ${account}        0 1\n`;

  it("takes the entry of the connecting end", () => {
    // Server on 0x43EF, client on 0xC001: the client's line has its own port first.
    const table = head + line("0100007F:43EF", "0100007F:C001", 969) + line("0100007F:C001", "0100007F:43EF", 1000);
    expect(uidFromTable(table, 0xc001, 0x43ef)).toBe(1000);
  });

  it("reads mapped IPv6 and ignores other addresses", () => {
    const mapped = "0000000000000000FFFF00000100007F";
    expect(uidFromTable(head + line(`${mapped}:C001`, `${mapped}:43EF`, 7), 0xc001, 0x43ef)).toBe(7);
    expect(uidFromTable(head + line("0A00000A:C001", "0A00000B:43EF", 7), 0xc001, 0x43ef)).toBeNull();
    expect(uidFromTable("", 1, 2)).toBeNull();
  });
});
