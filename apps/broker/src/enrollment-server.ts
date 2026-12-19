// Separate HTTPS origin, authenticated by a dedicated client CA. No hub routes.
import { readFileSync } from "node:fs";
import { createServer } from "node:https";
import { join } from "node:path";
import { enroll, missing } from "./enrollment.ts";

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
}, async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("Content-Security-Policy", "default-src 'none'; form-action 'self'; base-uri 'none'; frame-ancestors " + hub.origin);
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  const reply = (code: number, body: string) => {
    res.writeHead(code);
    res.end('<!doctype html><html lang="de"><meta name="color-scheme" content="light dark"><title>Zugang</title><body>' + body + '</body></html>');
  };
  if (req.headers.host !== entry.host || req.url !== "/") return reply(404, "Unbekannt");
  try {
    if (req.method === "GET") {
      const names = await missing(dir);
      // Names are validated identifiers from the root-owned rules file.
      return reply(200, names.length ? '<form method="post" autocomplete="off"><label>Zugang <select name="name">' +
        names.map(name => '<option>' + name + '</option>').join("") +
        '</select></label><p><label>Schlüssel <input required type="password" maxlength="4096" name="value" autocomplete="new-password"></label></p><button>Sicher hinterlegen</button></form>'
        : "Keine offenen Zugänge für eingerichtete Dienste.");
    }
    if (req.method !== "POST" || req.headers.origin !== entry.origin ||
        req.headers["content-type"] !== "application/x-www-form-urlencoded") return reply(403, "Abgelehnt");
    let body = "";
    req.setEncoding("utf8");
    for await (const chunk of req) {
      body += chunk;
      if (body.length > 50000) return reply(413, "Eingabe zu lang");
    }
    const form = new URLSearchParams(body);
    await enroll(dir, form.get("name") ?? "", form.get("value") ?? "");
    reply(201, "Gespeichert. Du kannst im Chat fortfahren.");
  } catch { reply(400, "Zugang konnte nicht verarbeitet werden. Bitte Konfiguration prüfen."); }
});
server.requestTimeout = 15000;
server.listen(Number(entry.port || 443), entry.hostname);
