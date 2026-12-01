import { mkdtemp, mkdir, rm, utimes, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Broker, type Service } from "../src/broker.ts";

export async function freePort(): Promise<number> {
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as { port: number };
  await new Promise((resolve) => server.close(resolve));
  return port;
}

/** A broker over a throwaway configuration directory, allowing the test's own account. */
export async function testBroker(services: Service[]) {
  const dir = await mkdtemp(join(tmpdir(), "p97-broker-"));
  await mkdir(join(dir, "keys"));
  const socketPath = join(dir, "control.sock");
  let clock = Date.now();
  const write = async (name: string, content: string) => {
    await writeFile(join(dir, name), content);
    // Two writes within one clock tick must still count as a change.
    clock += 2000;
    await utimes(join(dir, name), new Date(clock), new Date(clock));
  };
  const broker = new Broker({ configDir: dir, socketPath, allowUids: [process.getuid!()], services, pollMs: 30 });
  return {
    dir,
    socketPath,
    broker,
    secrets: (entries: Record<string, string>) => write("secrets.env", Object.entries(entries).map(([name, value]) => `${name}=${value}\n`).join("")),
    rules: (rules: object) => write("rules.json", JSON.stringify(rules)),
    async close() {
      await broker.stop();
      await rm(dir, { recursive: true, force: true });
    },
  };
}
