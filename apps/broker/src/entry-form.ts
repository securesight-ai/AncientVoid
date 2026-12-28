// EPIC-P124 (ADR-0166): the entry origin's one page — fill a missing value, or add an API access from a
// proposal. The proposal arrives in the URL fragment, never in a request. Only the person at the device
// submits; the value stands in the form alone and never leaves this origin except to `mobile/`.
import { randomBytes } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import { askUnlockSocket, createAccess, enroll, EntryError, missing, type PasswordCheck } from "./enrollment.ts";
import { adminAction, adminPage, unlockForm } from "./entry-admin.ts";
import { escape } from "./entry-html.ts";

export interface EntryOrigin {
  dir: string;
  /** Checks the password of the admin tier; without it the root unit behind the socket is asked. */
  check?: PasswordCheck;
  entry: URL;
  hub: URL;
}

/** What the form may show again: names, target and paths — never the value. */
interface Shown {
  name: string;
  secret: string;
  target: string;
  paths: string[];
  header: string;
  template: string;
  check: string;
  reason: string;
  origin: "hub" | "agent";
}

/**
 * Admin tier (ADR-0170): the password of the hub account opens the full form for 15 minutes. The
 * unlock travels as a hidden field of this page, not as a cookie: a cookie would also be sent to
 * the hub on another port of the same host.
 */
const ADMIN_TTL_MS = 15 * 60 * 1000;
const adminTokens = new Map<string, number>();
let failures: number[] = [];

function unlocked(token: string): boolean {
  for (const [known, expiry] of adminTokens) if (expiry < Date.now()) adminTokens.delete(known);
  return adminTokens.has(token);
}

/** Five wrong passwords, no matter from which device, close the unlock for a minute. */
function tooManyFailures(): boolean {
  failures = failures.filter((at) => at > Date.now() - 60_000);
  return failures.length >= 5;
}

export async function handleEntry(req: IncomingMessage, res: ServerResponse, origin: EntryOrigin): Promise<void> {
  const nonce = randomBytes(16).toString("base64");
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("Content-Security-Policy", `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'; form-action 'self'; base-uri 'none'; frame-ancestors ${origin.hub.origin}`);
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  const reply = (code: number, body: string, script = "") => {
    res.writeHead(code);
    res.end('<!doctype html><html lang="de"><head><meta charset="utf-8"><meta name="color-scheme" content="light dark"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Zugang</title>' +
      `<style nonce="${nonce}">${STYLE}</style></head>` +
      `<body>${body}${script === "" ? "" : `<script nonce="${nonce}">${script}</script>`}</body></html>`);
  };
  if (req.headers.host !== origin.entry.host || req.url?.split("?")[0] !== "/") return reply(404, "<p>Unbekannt</p>");
  try {
    if (req.method === "GET") {
      const fill = await fillForm(origin.dir);
      return reply(200, `<h2>Zugang anlegen</h2><p>Hier hinterlegst du einen Schlüssel, den ein Agent braucht. Der Wert geht nur an diese Seite und wird geschützt gespeichert — er steht nie im Chat. Den Wert bekommst du nur vom Dienst, der ihn ausgestellt hat.</p>${form()}${fill}${unlockForm()}`, fillScript(FRAGMENT));
    }
    if (req.method !== "POST" || req.headers.origin !== origin.entry.origin || req.headers["content-type"] !== "application/x-www-form-urlencoded") return reply(403, "<p>Abgelehnt</p>");
    let body = "";
    req.setEncoding("utf8");
    for await (const chunk of req) {
      body += chunk;
      if (body.length > 10000) return reply(413, "<p>Eingabe zu lang</p>");
    }
    const fields = new URLSearchParams(body);
    const fillName = fields.get("name") ?? "";
    if (fields.get("kind") === "unlock") {
      if (tooManyFailures()) return reply(429, `<p role="alert">Zu viele Versuche. Bitte eine Minute warten.</p>${unlockForm()}`);
      let right: boolean;
      try {
        right = await (origin.check ?? askUnlockSocket())(fields.get("password") ?? "");
      } catch (err) {
        console.error(`entry: ${(err as Error).message}`);
        return reply(503, `<p role="alert">Die Passwortprüfung antwortet nicht, dein Passwort wurde nicht geprüft. Am Rechner hilft: <code>systemctl status ancientvoid-unlock.socket</code></p>${unlockForm()}`);
      }
      if (!right) {
        failures.push(Date.now());
        return reply(401, `<p role="alert">Passwort falsch.</p>${unlockForm()}`);
      }
      failures = [];
      const token = randomBytes(32).toString("hex");
      adminTokens.set(token, Date.now() + ADMIN_TTL_MS);
      console.error("entry: admin unlocked");
      return reply(200, await adminPage(origin.dir, token));
    }
    if (fields.get("kind")?.startsWith("admin-")) {
      const token = fields.get("admin") ?? "";
      if (!unlocked(token)) return reply(403, `<p role="alert">Die Freischaltung ist abgelaufen. Es wurde nichts geändert.</p>${unlockForm()}`);
      const done = await adminAction(origin.dir, fields);
      const notice = `<p role="${done.ok ? "status" : "alert"}">${escape(done.text)}</p>`;
      return reply(done.ok ? 200 : 400, notice + await adminPage(origin.dir, token), done.ok ? told({ source: "av-entry", type: "access.stored", name: done.name }, origin.hub.origin) : "");
    }
    if (fields.get("kind") === "new") {
      const shown: Shown = {
        name: fillName,
        secret: fields.get("secret") ?? "",
        target: fields.get("target") ?? "",
        paths: (fields.get("paths") ?? "").split(/\r?\n/).map(path => path.trim()).filter(path => path !== ""),
        header: fields.get("header") ?? "",
        template: fields.get("template") ?? "",
        check: fields.get("check") ?? "",
        reason: fields.get("reason") ?? "",
        origin: fields.get("origin") === "hub" ? "hub" : "agent",
      };
      try {
        await createAccess(origin.dir, { ...shown, value: fields.get("value") ?? "" });
      } catch (err) {
        if (!(err instanceof EntryError)) throw err;
        // The form stays filled, only the key has to be typed again.
        return reply(400, `<p role="alert">${escape(err.message)}</p><h2>Zugang anlegen</h2>${form()}`, fillScript(JSON.stringify(shown).replace(/</g, "\\u003c")));
      }
      // The window in the PWA learns that the access exists; it then asks the hub for the probe.
      return reply(201, `<p>Zugang „${escape(shown.name)}“ ist angelegt. Du kannst das Fenster schließen.</p>`, told({ source: "av-entry", type: "access.stored", name: shown.name }, origin.hub.origin));
    }
    try {
      await enroll(origin.dir, fillName, fields.get("value") ?? "");
    } catch (err) {
      if (!(err instanceof EntryError)) throw err;
      return reply(400, `<p role="alert">${escape(err.message)}</p>`);
    }
    return reply(201, "<p>Gespeichert. Du kannst das Fenster schließen.</p>", told({ source: "av-entry", type: "access.stored", name: fillName }, origin.hub.origin));
  } catch (err) {
    // Named in the journal; no message on this path carries a value.
    console.error(`entry: ${err instanceof Error ? err.message : String(err)}`);
    return reply(400, "<p>Zugang konnte nicht verarbeitet werden. Bitte Konfiguration prüfen.</p>");
  }
}

const STYLE = `
  body{font:1rem/1.5 system-ui;margin:auto;max-width:34rem;padding:1rem;color:CanvasText;background:Canvas}
  form{padding:1rem;border:1px solid color-mix(in srgb,CanvasText 18%,transparent);border-radius:1rem}
  p{margin:0 0 1rem;overflow-wrap:anywhere}
  input,textarea,select,button{box-sizing:border-box;font:inherit;width:100%;padding:.65rem;border-radius:.55rem;border:1px solid GrayText}
  input,textarea,select{margin-top:.25rem;background:Field;color:FieldText}
  button{font-weight:600;background:#3755ba;color:white;border:0;cursor:pointer}
  :focus-visible{outline:3px solid Highlight;outline-offset:2px}
  details{margin:0 0 .75rem}
  summary{cursor:pointer;padding:.65rem 0;font-weight:600;overflow-wrap:anywhere}
  details form+form{margin-top:.75rem}
  .danger{background:#b3261e}
  [type=checkbox]{width:auto}
  [role=status]{border-inline-start:4px solid #2e7d32;padding-inline-start:.75rem}
  [role=alert]{border-inline-start:4px solid #d97706;padding-inline-start:.75rem}
`;

async function fillForm(dir: string): Promise<string> {
  const names = await missing(dir);
  if (!names.length) return "<p>Keine offenen Zugänge für eingerichtete Dienste.</p>";
  // Names are validated identifiers from the root-owned rules file.
  return '<h2>Offenen Zugang hinterlegen</h2><form method="post" autocomplete="off"><input type="hidden" name="kind" value="fill"><label>Zugang <select name="name">' +
    names.map(name => `<option>${escape(name)}</option>`).join("") +
    '</select></label><p><label>Schlüssel <input required type="password" maxlength="4096" name="value" autocomplete="new-password"></label></p><button>Sicher hinterlegen</button></form>';
}

function form(): string {
  return '<form method="post" autocomplete="off"><input type="hidden" name="kind" value="new"><input type="hidden" name="origin" value="agent"><input type="hidden" name="reason">' +
    '<p><label>Name der Regel <input name="name" required maxlength="41" pattern="[a-z0-9][a-z0-9-]*" size="24"></label></p>' +
    '<p><label>Name des Schlüssels <input name="secret" required maxlength="64" size="24"></label></p>' +
    '<p><label>Ziel (Schema, Host, Port) <input name="target" type="url" required size="36" placeholder="https://host"></label></p>' +
    '<p><label>Pfadanfänge, einer je Zeile <textarea name="paths" rows="3" required></textarea></label></p>' +
    '<p><label>Kopfzeile <input name="header" required value="authorization"></label></p>' +
    '<p><label>Schablone der Kopfzeile <input name="template" required value="Bearer {secret}"></label></p>' +
    '<p><label>Pfad der Probe <input name="check" required value="/"></label></p>' +
    '<p>Grund: <span id="reason"></span></p>' +
    '<p><label>Schlüssel <input required type="password" maxlength="4096" name="value" autocomplete="new-password"></label></p>' +
    '<p>Prüfe Ziel und Pfade, bevor du den Schlüssel einfügst. Der Schlüssel geht nur an dieses Ziel.</p>' +
    "<button>Zugang anlegen</button></form>";
}

/** Tells the PWA window that opened this page what happened; the hub origin comes from the configuration, never from the request. */
function told(message: object, hub: string): string {
  const send = `w.postMessage(${JSON.stringify(message).replace(/</g, "\\u003c")}, ${JSON.stringify(hub)})`;
  return `(function () { var w = window.opener && window.opener !== window ? window.opener : window.parent !== window ? window.parent : null; if (w) ${send}; })();`;
}

/** `FRAGMENT`: the proposal sits in `#p=<base64url of JSON>`. Otherwise: the JSON itself, already quoted. */
const FRAGMENT = Symbol("fragment");
type ProposalSource = typeof FRAGMENT | string;

/** Fills the form from the proposal — as values and text, never as markup — and drops the fragment from the address. */
function fillScript(source: ProposalSource): string {
  const read = source === FRAGMENT
    ? `var hint = new URLSearchParams(location.hash.slice(1)).get("secret");
if (hint && /^[A-Z][A-Z0-9_]{0,63}$/.test(hint)) {
  history.replaceState(null, "", location.pathname);
  var pending = document.querySelector("select[name=name]");
  if (pending && Array.from(pending.options).some(function (option) { return option.value === hint; })) {
    pending.value = hint;
    pending.focus();
  } else {
    var secret = document.querySelector("input[name=secret]");
    if (secret) { secret.value = hint; }
    var key = document.querySelector('input[name=value]');
    if (key) key.focus();
  }
  return;
}
var raw = new URLSearchParams(location.hash.slice(1)).get("p");\nif (!raw) return;\nvar binary = atob(raw.replace(/-/g, "+").replace(/_/g, "/"));\nvar bytes = Uint8Array.from(binary, function (sign) { return sign.charCodeAt(0); });\nvar p = JSON.parse(new TextDecoder().decode(bytes));`
    : `var p = ${source};`;
  return `(function () {
  try {
    ${read}
    var text = function (value) { return typeof value === "string" ? value : ""; };
    ["name", "secret", "target", "header", "template", "check"].forEach(function (field) {
      var input = document.querySelector('[name="' + field + '"]');
      if (input) input.value = text(p[field]).slice(0, 200);
    });
    var paths = document.querySelector("[name=paths]");
    if (paths && Array.isArray(p.paths)) paths.value = p.paths.slice(0, 20).map(text).join("\\n");
    var origin = document.querySelector("[name=origin]");
    if (origin) origin.value = p.origin === "hub" ? "hub" : "agent";
    var reason = document.querySelector("[name=reason]");
    if (reason) reason.value = text(p.reason).slice(0, 200);
    var shown = document.getElementById("reason");
    if (shown) shown.textContent = text(p.reason).slice(0, 200);
  } catch (err) {}
  history.replaceState(null, "", location.pathname);
})();`;
}
