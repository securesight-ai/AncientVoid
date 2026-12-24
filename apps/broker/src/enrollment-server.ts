// Separate HTTPS origin, authenticated by a dedicated client CA. No hub routes.
import { readFileSync } from "node:fs";
import { createServer } from "node:https";
import { join } from "node:path";
import { handleEntry } from "./entry-form.ts";

const dir = process.argv[2] ?? "/etc/ancientvoid-broker";
function origin(value: string | undefined): URL {
  const url = new URL(value ?? "");
  if (url.protocol !== "https:" || url.origin !== value) throw new Error("HTTPS-Origin erforderlich");
  return url;
}
const entry = origin(process.env.AV_ENTRY_ORIGIN);
const hub = origin(process.env.AV_HUB_ORIGIN);
if (!entry.port || Number(entry.port) < 1024 || entry.hostname === hub.hostname) throw new Error("Separater Host erforderlich");
const pem = (file: string) => readFileSync(join(dir, file));
const server = createServer({
  key: pem("entry.key"), cert: pem("entry.pem"), ca: pem("devices-ca.pem"),
  requestCert: true, rejectUnauthorized: true, minVersion: "TLSv1.3",
}, (req, res) => void handleEntry(req, res, { dir, entry, hub }));
server.requestTimeout = 15000;
server.listen(Number(entry.port || 443), entry.hostname);
