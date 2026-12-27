// EPIC-P124 (ADR-0166): the entry origin's one page — fill a missing value, or add an API access from a
// proposal. The proposal arrives in the URL fragment, never in a request. Only the person at the device
// submits; the value stands in the form alone and never leaves this origin except to `mobile/`.
import { randomBytes } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import { createAccess, createDeviceAccess, deleteDeviceAccess, enroll, EntryError, listDeviceRules, missing, overwriteValue, updateDeviceAccess, verifyPassword, type DeviceAccessInput, type DeviceRuleKind } from "./enrollment.ts";

export interface EntryOrigin {
  dir: string;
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

const SIGNS: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const escape = (text: string): string => text.replace(/[&<>"']/g, (sign) => SIGNS[sign]!);

/** Admin tier (ADR-0170): a password unlock, checked like `sudo`, opens the full form for 15 minutes. */
const ADMIN_COOKIE = "av-admin";
const ADMIN_TTL_MS = 15 * 60 * 1000;
const adminSessions = new Map<string, number>();
const unlockAttempts = new Map<string, { count: number; reset: number }>();

function isAdmin(req: IncomingMessage): boolean {
  const token = (req.headers.cookie ?? "").split(";").map(part => part.trim()).find(part => part.startsWith(ADMIN_COOKIE + "="))?.slice(ADMIN_COOKIE.length + 1);
  if (!token) return false;
  const expiry = adminSessions.get(token);
  if (expiry === undefined || expiry < Date.now()) { adminSessions.delete(token); return false; }
  return true;
}

function unlockAllowed(key: string): boolean {
  const now = Date.now();
  const attempt = unlockAttempts.get(key);
  if (attempt && attempt.reset < now) unlockAttempts.delete(key);
  const current = unlockAttempts.get(key);
  if (current && current.count >= 5) return false;
  unlockAttempts.set(key, { count: (current?.count ?? 0) + 1, reset: now + 60_000 });
  return true;
}

function adminCookie(token: string): string {
  return `${ADMIN_COOKIE}=${token}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=${ADMIN_TTL_MS / 1000}`;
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
      if (isAdmin(req)) return reply(200, await adminPage(origin.dir));
      const names = await missing(origin.dir);
      // Names are validated identifiers from the root-owned rules file.
      const fill = names.length
        ? '<h2>Offenen Zugang hinterlegen</h2><form method="post" autocomplete="off"><input type="hidden" name="kind" value="fill"><label>Zugang <select name="name">' +
          names.map(name => `<option>${escape(name)}</option>`).join("") +
          '</select></label><p><label>Schlüssel <input required type="password" maxlength="4096" name="value" autocomplete="new-password"></label></p><button>Sicher hinterlegen</button></form>'
        : "<p>Keine offenen Zugänge für eingerichtete Dienste.</p>";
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
      if (!unlockAllowed(req.socket.remoteAddress ?? "?")) return reply(429, "<p>Zu viele Versuche. Bitte eine Minute warten.</p>");
      if (!(await verifyPassword(origin.dir, fields.get("password") ?? ""))) return reply(401, `<p role="alert">Passwort falsch.</p>${unlockForm()}`);
      const token = randomBytes(32).toString("hex");
      adminSessions.set(token, Date.now() + ADMIN_TTL_MS);
      res.setHeader("Set-Cookie", adminCookie(token));
      return reply(200, await adminPage(origin.dir));
    }
    if (fields.get("kind")?.startsWith("admin-")) {
      if (!isAdmin(req)) return reply(403, "<p>Bitte zuerst mit dem Passwort freischalten.</p>");
      return await handleAdmin(origin, fields, reply);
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
  [role=alert]{border-inline-start:4px solid #d97706;padding-inline-start:.75rem}
`;

function unlockForm(): string {
  return '<h2>Admin-Stufe</h2><p>Mit dem Passwort deines Kontos schaltest du die volle Form frei: SSH-, Datenbank- und sudo-Regeln anlegen, Gerät-Regeln ändern und löschen, Schlüssel überschreiben. Das Passwort wird nur geprüft und nie gespeichert. Die Freischaltung gilt 15 Minuten.</p>' +
    '<form method="post" autocomplete="off"><input type="hidden" name="kind" value="unlock"><p><label>Passwort <input required type="password" name="password" autocomplete="current-password"></label></p><button>Freischalten</button></form>';
}

async function adminPage(dir: string): Promise<string> {
  const rules = await listDeviceRules(dir);
  const list = rules.length
    ? '<ul>' + rules.map(rule => `<li>${escape(rule.name)} (${escape(rule.kind)}): ${escape(rule.summary)}${rule.reason ? ` — ${escape(rule.reason)}` : ""} <form method="post" style="display:inline;border:0;padding:0"><input type="hidden" name="kind" value="admin-delete"><input type="hidden" name="name" value="${escape(rule.name)}"><button>Löschen</button></form></li>`).join("") + '</ul>'
    : "<p>Noch keine Gerät-Regeln.</p>";
  const updates = rules.map(rule => `<h4>${escape(rule.name)} (${escape(rule.kind)}) ändern</h4>${adminForm("admin-update", rule.kind, updateFields(rule.kind), rule.name)}`).join("");
  return `<h2>Admin-Stufe</h2><p>Freigeschaltet. Änderungen gelten sofort für Gerät-Regeln; sudo-Regeln wirken nach dem nächsten <code>apply.sh</code>.</p>` +
    `<h3>Gerät-Regeln</h3>${list}${updates}` +
    `<h3>SSH-Regel anlegen</h3>${adminForm("admin-create", "ssh", '<p><label>Host <input name="host" required size="36"></label></p><p><label>Benutzer <input name="user" required size="24"></label></p><p><label>Port <input name="port" type="number" min="1" max="65535" value="22"></label></p><p><label>Name des Schlüssels (optional, wenn ein Schlüsselpfad gesetzt ist) <input name="secret" size="24"></label></p><p><label>Schlüsselpfad auf diesem Rechner (optional) <input name="key" size="36"></label></p><p><label>Schlüssel <input type="password" maxlength="4096" name="value" autocomplete="new-password"></label></p>')}` +
    `<h3>Datenbank-Regel anlegen</h3>${adminForm("admin-create", "postgres", '<p><label>Host <input name="host" required size="36"></label></p><p><label>Datenbank-Port <input name="dbPort" type="number" min="1" max="5432" value="5432"></label></p><p><label>Benutzer <input name="user" required size="24"></label></p><p><label>Datenbank <input name="database" required size="24"></label></p><p><label>TLS <select name="tls"><option>verify</option><option>require</option><option>off</option></select></label></p><p><label>Name des Schlüssels <input name="secret" required size="24"></label></p><p><label>Schlüssel <input required type="password" maxlength="4096" name="value" autocomplete="new-password"></label></p>')}` +
    `<h3>sudo-Regel anlegen</h3><p>Nur feste Befehle, keine Platzhalter. Die Regel wirkt erst nach <code>sudo /usr/local/lib/ancientvoid-broker/install/apply.sh</code>.</p>${adminForm("admin-create", "sudo", '<p><label>Befehl, Wörter durch Leerzeichen getrennt <input name="command" required size="48" placeholder="/usr/bin/systemctl --no-pager status"></label></p><p><label><input type="checkbox" name="allowExec" value="1" style="width:auto"> allowExec (Befehle dürfen selbst Programme starten)</label></p>')}` +
    `<h3>Schlüssel überschreiben</h3><form method="post" autocomplete="off"><input type="hidden" name="kind" value="admin-overwrite"><p><label>Name des Schlüssels <input name="secret" required size="24"></label></p><p><label>Neuer Schlüssel <input required type="password" maxlength="4096" name="value" autocomplete="new-password"></label></p><button>Überschreiben</button></form>`;
}

function updateFields(ruleKind: string): string {
  if (ruleKind === "ssh") return '<p><label>Host <input name="host" required size="36"></label></p><p><label>Benutzer <input name="user" required size="24"></label></p><p><label>Port <input name="port" type="number" min="1" max="65535" value="22"></label></p><p><label>Name des Schlüssels <input name="secret" size="24"></label></p><p><label>Schlüsselpfad auf diesem Rechner (optional) <input name="key" size="36"></label></p><p><label>Neuer Schlüssel (leer lassen, wenn unverändert) <input type="password" maxlength="4096" name="value" autocomplete="new-password"></label></p>';
  if (ruleKind === "postgres") return '<p><label>Host <input name="host" required size="36"></label></p><p><label>Datenbank-Port <input name="dbPort" type="number" min="1" max="5432" value="5432"></label></p><p><label>Benutzer <input name="user" required size="24"></label></p><p><label>Datenbank <input name="database" required size="24"></label></p><p><label>TLS <select name="tls"><option>verify</option><option>require</option><option>off</option></select></label></p><p><label>Name des Schlüssels <input name="secret" required size="24"></label></p><p><label>Neuer Schlüssel (leer lassen, wenn unverändert) <input type="password" maxlength="4096" name="value" autocomplete="new-password"></label></p>';
  return '<p><label>Befehl, Wörter durch Leerzeichen getrennt <input name="command" required size="48"></label></p><p><label><input type="checkbox" name="allowExec" value="1" style="width:auto"> allowExec</label></p>';
}

function adminForm(kind: string, ruleKind: string, fields: string, name?: string): string {
  const nameField = name === undefined
    ? '<p><label>Name der Regel <input name="name" required maxlength="41" pattern="[a-z0-9][a-z0-9-]*" size="24"></label></p>'
    : `<input type="hidden" name="name" value="${escape(name)}">`;
  return `<form method="post" autocomplete="off"><input type="hidden" name="kind" value="${kind}"><input type="hidden" name="ruleKind" value="${ruleKind}">${nameField}${fields}<p><label>Grund <input name="reason" maxlength="200" size="36"></label></p><button>${name === undefined ? "Anlegen" : "Ändern"}</button></form>`;
}

async function handleAdmin(origin: EntryOrigin, fields: URLSearchParams, reply: (code: number, body: string, script?: string) => void): Promise<void> {
  const kind = fields.get("kind") ?? "";
  const name = fields.get("name") ?? "";
  try {
    if (kind === "admin-delete") {
      const deleted = await deleteDeviceAccess(origin.dir, name);
      console.error(`entry: admin delete ${deleted.kind} ${deleted.name}`);
      return reply(200, `<p>„${escape(name)}“ gelöscht.</p>`, told({ source: "av-entry", type: "access.stored", name }, origin.hub.origin));
    }
    if (kind === "admin-overwrite") {
      await overwriteValue(origin.dir, fields.get("secret") ?? "", fields.get("value") ?? "");
      console.error(`entry: admin overwrite ${fields.get("secret") ?? ""}`);
      return reply(201, "<p>Überschrieben.</p>", told({ source: "av-entry", type: "access.stored", name: fields.get("secret") ?? "" }, origin.hub.origin));
    }
    const ruleKind = fields.get("ruleKind") as DeviceRuleKind;
    if (ruleKind !== "ssh" && ruleKind !== "postgres" && ruleKind !== "sudo") return reply(400, "<p>Unbekannte Art.</p>");
    const input = deviceInput(fields, ruleKind);
    if (kind === "admin-create") {
      const created = await createDeviceAccess(origin.dir, input);
      console.error(`entry: admin create ${created.kind} ${created.name}`);
      return reply(201, `<p>„${escape(name)}“ ist angelegt.</p>`, told({ source: "av-entry", type: "access.stored", name }, origin.hub.origin));
    }
    if (kind === "admin-update") {
      const updated = await updateDeviceAccess(origin.dir, name, input);
      console.error(`entry: admin update ${updated.kind} ${updated.name}`);
      return reply(200, `<p>„${escape(name)}“ geändert.</p>`, told({ source: "av-entry", type: "access.stored", name }, origin.hub.origin));
    }
    return reply(400, "<p>Unbekannte Aktion.</p>");
  } catch (err) {
    if (!(err instanceof EntryError)) throw err;
    return reply(400, `<p role="alert">${escape(err.message)}</p>`);
  }
}

function deviceInput(fields: URLSearchParams, ruleKind: DeviceRuleKind): DeviceAccessInput {
  const get = (key: string) => fields.get(key) ?? "";
  const rule: Record<string, unknown> = {};
  if (ruleKind === "ssh") {
    rule.host = get("host"); rule.user = get("user");
    if (get("port")) rule.port = Number(get("port"));
    if (get("key")) rule.key = get("key");
    if (get("secret")) rule.secret = get("secret");
  } else if (ruleKind === "postgres") {
    rule.host = get("host"); rule.user = get("user"); rule.database = get("database"); rule.tls = get("tls") || "verify";
    if (get("dbPort")) rule.dbPort = Number(get("dbPort"));
    if (get("secret")) rule.secret = get("secret");
  } else {
    rule.command = get("command").split(/\s+/).filter(word => word !== "");
    if (fields.get("allowExec") === "1") rule.allowExec = true;
  }
  const secret = typeof rule.secret === "string" ? rule.secret : undefined;
  return { kind: ruleKind, name: get("name"), reason: get("reason"), origin: "hub", rule, ...(secret ? { secret } : {}), ...(get("value") ? { value: get("value") } : {}) };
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
