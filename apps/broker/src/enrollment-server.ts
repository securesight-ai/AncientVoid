// Separate HTTPS origin, authenticated by a dedicated device CA (EPIC-P124 T124.3: set up by
// install.sh --entry). No hub routes.
import { readFileSync } from "node:fs";
import { createServer, type ServerOptions } from "node:https";
import { join } from "node:path";
import { entryHosts } from "./entry-origin.ts";
import { handleEntry } from "./entry-form.ts";

const dir = process.argv[2] ?? "/etc/ancientvoid-broker";
function origin(value: string | undefined): URL {
  const url = new URL(value ?? "");
  if (url.protocol !== "https:" || url.origin !== value) throw new Error("HTTPS-Origin erforderlich");
  return url;
}
const entry = origin(process.env.AV_ENTRY_ORIGIN);
const hub = origin(process.env.AV_HUB_ORIGIN);
// One host with another port is enough: cookies are not isolated by port, and this origin sets none.
if (entry.origin === hub.origin) throw new Error("Eigene Origin erforderlich");
if (!entry.port || Number(entry.port) < 1024) throw new Error("Port ab 1024 erforderlich");
const addresses = await entryHosts(entry.hostname);
if (addresses.length === 0) throw new Error(`Host der Eingabe-Origin nicht auflösbar: ${entry.hostname}`);
const pem = (file: string) => readFileSync(join(dir, "entry", file));
const options: ServerOptions = {
  key: pem("server.key"), cert: pem("server.pem"), ca: pem("ca.pem"),
  requestCert: true, rejectUnauthorized: true, minVersion: "TLSv1.3",
};
// Every address of the host name, not only the first a device may try.
for (const address of addresses) {
  const server = createServer(options, (req, res) => void handleEntry(req, res, { dir, entry, hub }));
  server.requestTimeout = 15000;
  server.on("error", (err) => {
    console.error(`ancientvoid-enrollment ${address}: ${err.message}`);
    process.exit(1);
  });
  server.listen(Number(entry.port), address, () => console.error(`ancientvoid-enrollment ready ${entry.origin} (${address})`));
}
