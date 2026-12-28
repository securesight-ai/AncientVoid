// The admin tier of the entry page (ADR-0170): device rules of every kind, after the unlock in entry-form.ts.
import type { DeviceRuleKind } from "./config.ts";
import { createDeviceAccess, deleteDeviceAccess, EntryError, listDeviceRules, overwriteValue, ruleTarget, updateDeviceAccess, type DeviceAccessInput, type DeviceRule } from "./enrollment.ts";
import { escape } from "./entry-html.ts";

const KINDS: Record<DeviceRuleKind, string> = { http: "API", ssh: "SSH", postgres: "Datenbank", sudo: "sudo" };
const APPLY = "sudo /usr/local/lib/ancientvoid-broker/install/apply.sh";

export function unlockForm(): string {
  return '<h2>Admin-Stufe</h2><p>Mit dem Passwort deines Kontos auf dem Rechner legst du auch SSH-, Datenbank- und sudo-Regeln an, änderst oder löschst Gerät-Regeln und überschreibst Schlüssel. Das Passwort wird nur geprüft und nie gespeichert. Die Freischaltung gilt 15 Minuten, bis du die Seite neu lädst.</p>' +
    '<form method="post" autocomplete="off"><input type="hidden" name="kind" value="unlock"><p><label>Passwort <input required type="password" maxlength="512" name="password" autocomplete="current-password"></label></p><button>Freischalten</button></form>';
}

function field(label: string, name: string, value: string | number | undefined, extra = ""): string {
  return `<p><label>${label} <input name="${name}" value="${escape(String(value ?? ""))}" ${extra}></label></p>`;
}

/** The fields of one kind; with a rule they show what holds now. The value itself is never shown. */
function ruleFields(kind: DeviceRuleKind, rule?: DeviceRule["rule"]): string {
  const now = (rule ?? {}) as Record<string, unknown> & { paths?: string[]; command?: string[]; upstream?: URL };
  const text = (key: string, fallback = ""): string => rule ? String(now[key] ?? "") : fallback;
  const secret = (needed: boolean, what: string): string =>
    field(needed ? "Name des Schlüssels" : "Name des Passworts (leer, wenn eine Schlüsseldatei gesetzt ist)", "secret", text("secret"), `maxlength="64"${needed ? " required" : ""}${text("secret") ? " readonly" : ""}`) +
    `<p><label>${rule ? `Neuer Wert (leer lassen, wenn unverändert)` : what} <input type="password" maxlength="4096" name="value" autocomplete="new-password"${needed && !rule ? " required" : ""}></label></p>`;
  if (kind === "http") {
    return field("Ziel (Schema, Host, Port)", "target", now.upstream?.origin, 'type="url" required placeholder="https://host"') +
      `<p><label>Pfadanfänge, einer je Zeile <textarea name="paths" rows="3" required>\n${escape((now.paths ?? []).join("\n"))}</textarea></label></p>` +
      field("Kopfzeile", "header", text("header", "authorization"), "required") + field("Schablone der Kopfzeile", "template", text("value", "Bearer {secret}"), "required") +
      field("Pfad der Probe (optional)", "check", text("check")) + secret(true, "Schlüssel");
  }
  if (kind === "ssh") {
    return field("Host", "host", text("host"), "required") + field("Benutzer", "user", text("user"), "required") + field("Port", "port", text("port", "22"), 'type="number" min="1" max="65535" required') +
      field("Schlüsseldatei im Konfigurationsordner (optional)", "key", text("key"), 'placeholder="keys/name"') + secret(false, "Passwort");
  }
  if (kind === "postgres") {
    return field("Host", "host", text("host"), "required") + field("Datenbank-Port", "dbPort", text("dbPort", "5432"), 'type="number" min="1" max="65535" required') +
      field("Benutzer", "user", text("user"), "required") + field("Datenbank", "database", text("database"), "required") +
      `<p><label>TLS <select name="tls">${["verify", "require", "off"].map((tls) => `<option${text("tls") === tls ? " selected" : ""}>${tls}</option>`).join("")}</select></label></p>` +
      field("CA-Datei im Konfigurationsordner (optional)", "ca", text("ca")) + secret(true, "Passwort");
  }
  return field("Befehl, Wörter durch Leerzeichen getrennt", "command", (now.command ?? []).join(" "), 'required placeholder="/usr/bin/systemctl restart nginx.service"') +
    `<p><label><input type="checkbox" name="allowExec" value="1"${now.allowExec === true ? " checked" : ""}> Der Befehl darf selbst Programme starten</label></p>` +
    `<p>Nur feste Befehle, keine Platzhalter. Die Regel gilt erst nach <code>${APPLY}</code>.</p>`;
}

export async function adminPage(dir: string, token: string): Promise<string> {
  const post = (kind: string, inner: string, button: string, danger = false): string =>
    `<form method="post" autocomplete="off"><input type="hidden" name="admin" value="${token}"><input type="hidden" name="kind" value="${kind}">${inner}<button${danger ? ' class="danger"' : ""}>${button}</button></form>`;
  const hidden = (name: string, value: string): string => `<input type="hidden" name="${name}" value="${escape(value)}">`;
  const rules = (await listDeviceRules(dir)).map(({ name, kind, rule, reason }) =>
    `<details><summary>${escape(name)} · ${KINDS[kind]} · ${escape(ruleTarget(rule))}</summary>` +
    post("admin-update", hidden("ruleKind", kind) + hidden("name", name) + ruleFields(kind, rule) + field("Grund", "reason", reason, 'maxlength="200"'), "Änderungen speichern") +
    post("admin-delete", hidden("name", name), "Regel löschen", true) + "</details>").join("");
  const create = (Object.keys(KINDS) as DeviceRuleKind[]).map((kind) =>
    `<details><summary>${KINDS[kind]}-Regel anlegen</summary>` +
    post("admin-create", hidden("ruleKind", kind) + field("Name der Regel", "name", "", 'required maxlength="41" pattern="[a-z0-9][a-z0-9-]*"') + ruleFields(kind) + field("Grund", "reason", "", 'maxlength="200"'), "Anlegen") + "</details>").join("");
  return `<h2>Admin-Stufe</h2><p>Freigeschaltet für 15 Minuten. Änderungen gelten sofort, sudo-Regeln erst nach <code>${APPLY}</code> am Rechner.</p>` +
    `<h3>Gerät-Regeln</h3>${rules || "<p>Noch keine Gerät-Regeln.</p>"}<h3>Neue Regel</h3>${create}` +
    `<h3>Hinterlegten Wert ersetzen</h3>${post("admin-overwrite", field("Name des Schlüssels", "secret", "", 'required maxlength="64"') + '<p><label>Neuer Wert <input required type="password" maxlength="4096" name="value" autocomplete="new-password"></label></p>', "Ersetzen")}`;
}

/** One admin action. Refusals come back as a sentence; the journal names what changed, never a value. */
export async function adminAction(dir: string, fields: URLSearchParams): Promise<{ ok: boolean; name: string; text: string }> {
  const kind = fields.get("kind");
  const name = fields.get(kind === "admin-overwrite" ? "secret" : "name") ?? "";
  try {
    if (kind === "admin-overwrite") {
      await overwriteValue(dir, name, fields.get("value") ?? "");
      console.error(`entry: admin overwrite ${name}`);
      return { ok: true, name, text: `Der Wert für „${name}“ ist ersetzt.` };
    }
    if (kind === "admin-delete") {
      const deleted = await deleteDeviceAccess(dir, name);
      console.error(`entry: admin delete ${deleted.kind} ${name}`);
      return { ok: true, name, text: `„${name}“ ist gelöscht.${deleted.kind === "sudo" ? ` Am Rechner gilt die sudo-Regel weiter bis ${APPLY}.` : ""}` };
    }
    const input = deviceInput(fields);
    if (kind !== "admin-create" && kind !== "admin-update") throw new EntryError("Unbekannte Aktion.");
    await (kind === "admin-create" ? createDeviceAccess(dir, input) : updateDeviceAccess(dir, name, input));
    console.error(`entry: ${kind.replace("-", " ")} ${input.kind} ${name}`);
    return { ok: true, name, text: `„${name}“ ist ${kind === "admin-create" ? "angelegt" : "geändert"}.${input.kind === "sudo" ? ` Die Regel gilt nach ${APPLY}.` : ""}` };
  } catch (err) {
    if (!(err instanceof EntryError)) throw err;
    return { ok: false, name, text: err.message };
  }
}

function deviceInput(fields: URLSearchParams): DeviceAccessInput {
  const kind = fields.get("ruleKind") ?? "";
  if (!Object.hasOwn(KINDS, kind)) throw new EntryError("Unbekannte Art.");
  /** Empty fields are absent: the validator names what is missing. */
  const given = (from: string): string | undefined => fields.get(from)?.trim() || undefined;
  const picked = (...names: string[]) => Object.fromEntries(names.flatMap((key) => given(key) === undefined ? [] : [[key, given(key)!]]));
  const number = (key: string) => given(key) === undefined ? {} : { [key]: Number(given(key)) };
  const rules: Record<DeviceRuleKind, () => Record<string, unknown>> = {
    http: () => ({ ...picked("secret", "header", "check"), upstream: given("target"), value: given("template"), paths: (fields.get("paths") ?? "").split(/\r?\n/).map((path) => path.trim()).filter(Boolean) }),
    ssh: () => ({ ...picked("host", "user", "key", "secret"), ...number("port") }),
    postgres: () => ({ ...picked("host", "user", "database", "tls", "ca", "secret"), ...number("dbPort") }),
    sudo: () => ({ command: (given("command") ?? "").split(/\s+/).filter(Boolean), allowExec: fields.get("allowExec") === "1" }),
  };
  const value = fields.get("value");
  return { kind: kind as DeviceRuleKind, name: fields.get("name") ?? "", reason: (fields.get("reason") ?? "").trim(), origin: "hub", rule: rules[kind as DeviceRuleKind](), ...(value ? { value } : {}) };
}
