#!/usr/bin/env node
/**
 * ancientvoid-broker — started by systemd under its own account.
 *
 *   node main.ts --config /etc/ancientvoid-broker --run /run/ancientvoid-broker --allow-uid 1000
 */
import { join } from "node:path";
import { Broker } from "./broker.ts";
import { DEFAULT_CONFIG_DIR, DEFAULT_SOCKET } from "./control-client.ts";
import { services } from "./services.ts";

function options(name: string): string[] {
  return process.argv.flatMap((word, index) => (word === name && process.argv[index + 1] ? [process.argv[index + 1]!] : []));
}

const allowUids = options("--allow-uid").map(Number).filter(Number.isInteger);
if (allowUids.length === 0) {
  console.error("--allow-uid fehlt: ohne zugelassenes Konto startet der Vermittler nicht");
  process.exit(2);
}
const run = options("--run")[0];
const broker = new Broker({
  configDir: options("--config")[0] ?? DEFAULT_CONFIG_DIR,
  socketPath: run ? join(run, "control.sock") : DEFAULT_SOCKET,
  allowUids,
  services: services(),
  log: (line) => console.error(line),
});
for (const signal of ["SIGTERM", "SIGINT"] as const) process.once(signal, () => void broker.stop().then(() => process.exit(0)));
await broker.start();
console.error("ancientvoid-broker ready");
