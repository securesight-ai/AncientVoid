// Separate HTTPS origin, authenticated by a dedicated device CA (EPIC-P124 T124.3: set up by
// install.sh --entry). No hub routes.
import { readFileSync } from "node:fs";
import { createServer, type ServerOptions } from "node:https";
import { join } from "node:path";
import { entryHosts, entryPairs } from "./entry-origin.ts";
import { handleEntry } from "./entry-form.ts";

const dir = process.argv[2] ?? "/etc/ancientvoid-broker";
const pairs = entryPairs(process.env.AV_ENTRY_ORIGIN, process.env.AV_HUB_ORIGIN);
if (typeof pairs === "string") throw new Error(pairs);
const origins = pairs.map((pair) => ({ dir, entry: new URL(pair.origin), hub: new URL(pair.hubOrigin) }));
// One listener per address and port; two origins may share one, the Host header tells them apart.
const listeners = new Map<string, { address: string; port: number }>();
for (const { entry } of origins) {
  // One host with another port is enough: cookies are not isolated by port, and this origin sets none (ADR-0170).
  if (!entry.port || Number(entry.port) < 1024) throw new Error("Port ab 1024 erforderlich");
  const addresses = await entryHosts(entry.hostname);
  if (addresses.length === 0) throw new Error(`Host der Eingabe-Origin nicht auflösbar: ${entry.hostname}`);
  for (const address of addresses) listeners.set(`${address} ${entry.port}`, { address, port: Number(entry.port) });
}
const pem = (file: string) => readFileSync(join(dir, "entry", file));
const options: ServerOptions = {
  key: pem("server.key"), cert: pem("server.pem"), ca: pem("ca.pem"),
  requestCert: true, rejectUnauthorized: true, minVersion: "TLSv1.3",
};
// Every address of the host name, not only the first a device may try.
for (const { address, port } of listeners.values()) {
  // An unknown Host goes to the first origin, which refuses it.
  const server = createServer(options, (req, res) => void handleEntry(req, res, origins.find((o) => o.entry.host === req.headers.host) ?? origins[0]!));
  server.requestTimeout = 15000;
  server.on("error", (err) => {
    console.error(`ancientvoid-enrollment ${address}: ${err.message}`);
    process.exit(1);
  });
  server.listen(port, address, () => console.error(`ancientvoid-enrollment ready (${address} ${port})`));
}
