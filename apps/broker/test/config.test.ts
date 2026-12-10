import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parseSecrets as hubParse } from "../../hub/src/features/access/domain/secrets-file.ts";
import { parseRules, parseSecrets, readConfig } from "../src/config.ts";

const valid = {
  http: { wetter: { port: 17391, upstream: "https://api.example.org", secret: "WETTER_KEY" } },
  postgres: { lager: { port: 17392, host: "db.example.org", user: "lager", secret: "LAGER_PW" } },
  ssh: { kiste: { host: "kiste.example.org", user: "pflege", key: "keys/kiste" } },
  sudo: { neustart: ["/usr/bin/systemctl", "restart", "beispiel.service"] },
};

describe("broker rules (EPIC-P97, ADR-0139)", () => {
  it("reads a complete document with defaults", () => {
    const { rules, problems } = parseRules(JSON.stringify(valid));
    expect(problems).toEqual([]);
    expect(rules.http.get("wetter")).toMatchObject({ header: "authorization", value: "Bearer {secret}", paths: ["/"] });
    expect(rules.postgres.get("lager")).toMatchObject({ dbPort: 5432, database: "lager", tls: "verify" });
    expect(rules.ssh.get("kiste")).toMatchObject({ port: 22, key: "keys/kiste" });
    expect(rules.sudo.get("neustart")).toEqual({ command: ["/usr/bin/systemctl", "restart", "beispiel.service"], allowExec: false });
  });

  const wrong: [string, object][] = [
    ["unverschlüsseltes fremdes Ziel", { http: { a: { port: 17391, upstream: "http://api.example.org", secret: "K" } } }],
    ["Pfad im Ziel", { http: { a: { port: 17391, upstream: "https://api.example.org/v1", secret: "K" } } }],
    ["Zugangsdaten im Ziel", { http: { a: { port: 17391, upstream: "https://u:p@api.example.org", secret: "K" } } }],
    ["Wert ohne Platz", { http: { a: { port: 17391, upstream: "https://api.example.org", secret: "K", value: "fest" } } }],
    ["Zeilenumbruch im Kopf", { http: { a: { port: 17391, upstream: "https://api.example.org", secret: "K", value: "{secret}\r\nx: y" } } }],
    ["Prüfpfad zu fremdem Ziel", { http: { a: { port: 17391, upstream: "https://api.example.org", secret: "K", check: "//fremd.example/x" } } }],
    ["Prüfpfad mit Rückstrich", { http: { a: { port: 17391, upstream: "https://api.example.org", secret: "K", check: "/\\fremd.example" } } }],
    ["Verbindungskopf als Zugang", { http: { a: { port: 17391, upstream: "https://api.example.org", secret: "K", header: "Host" } } }],
    ["niedriger Port", { http: { a: { port: 80, upstream: "https://api.example.org", secret: "K" } } }],
    ["unbekanntes Feld", { http: { a: { port: 17391, upstream: "https://api.example.org", secret: "K", follow: true } } }],
    ["Schlüssel außerhalb", { ssh: { a: { host: "h", user: "u", key: "../fremd" } } }],
    ["Schlüssel absolut", { ssh: { a: { host: "h", user: "u", key: "/etc/passwd" } } }],
    ["Host als Option", { ssh: { a: { host: "-oProxyCommand=x", user: "u", secret: "K" } } }],
    ["Nutzer als Option", { ssh: { a: { host: "h", user: "-l", secret: "K" } } }],
    ["Anmeldung ohne alles", { ssh: { a: { host: "h", user: "u" } } }],
    ["Shell als root", { sudo: { a: ["/usr/bin/bash", "-c", "x"] } }],
    ["Versionsname als root", { sudo: { a: ["/usr/bin/python3.12", "x.py"] } }],
    ["Platzhalter", { sudo: { a: ["/usr/bin/systemctl", "restart", "*"] } }],
    ["relativer Pfad", { sudo: { a: ["systemctl", "restart", "x"] } }],
    ["Umweg im Pfad", { sudo: { a: ["/usr/bin/../bin/id"] } }],
    ["Komma trennt sudoers", { sudo: { a: ["/usr/bin/id", "a,b"] } }],
    ["systemctl edit", { sudo: { a: ["/usr/bin/systemctl", "edit", "x"] } }],
    ["status mit Pager", { sudo: { a: ["/usr/bin/systemctl", "status", "x"] } }],
    ["fremdes systemd-Ziel", { sudo: { a: ["/usr/bin/systemctl", "--host=a", "restart", "x"] } }],
    ["Journal mit Pager", { sudo: { a: ["/usr/bin/journalctl", "-u", "x"] } }],
    ["Großbuchstaben im Namen", { sudo: { Neu: ["/usr/bin/id"] } }],
  ];
  it.each(wrong)("drops and names: %s", (_label, document) => {
    const { rules, problems } = parseRules(JSON.stringify(document));
    expect(problems).toHaveLength(1);
    expect([...rules.http, ...rules.postgres, ...rules.ssh, ...rules.sudo]).toEqual([]);
  });

  it("refuses a port used twice and keeps the first rule", () => {
    const { rules, problems } = parseRules(JSON.stringify({ http: valid.http, postgres: { lager: { ...valid.postgres.lager, port: 17391 } } }));
    expect(rules.http.size).toBe(1);
    expect(rules.postgres.size).toBe(0);
    expect(problems).toEqual(["postgres.lager: Port 17391 ist doppelt"]);
  });

  it("does not quote file content when the document is broken", () => {
    expect(parseRules('{"x": Hagebutte-123}').problems.join()).not.toContain("Hagebutte");
  });

  it("reads the secrets format exactly like the hub", () => {
    const text = '﻿# c\r\nA=1111\n export B="zwei zwei"\nC=\'drei\'\nD=\nkaputt\nE = "mit # raute" \nA=neu-4444\n';
    const mine = parseSecrets(text);
    const theirs = hubParse(text);
    expect([...mine.entries]).toEqual([...theirs.entries]);
    expect(mine.badLines).toEqual(theirs.badLines);
  });

  it("names missing files and bad lines, never a value", async () => {
    const dir = await mkdtemp(join(tmpdir(), "p97-broker-config-"));
    await writeFile(join(dir, "secrets.env"), "LEER=\nVOLL=Schlehe-2210\nSchlehe-ohne-Name\n");
    const config = await readConfig(dir);
    expect([...config.secrets.keys()]).toEqual(["VOLL"]);
    expect(config.problems.join("\n")).toContain("Zeile 3");
    expect(config.problems.join("\n")).toContain("rules.json nicht lesbar (ENOENT)");
    expect(config.problems.join("\n")).not.toContain("Schlehe");
    await rm(dir, { recursive: true, force: true });
  });
});
