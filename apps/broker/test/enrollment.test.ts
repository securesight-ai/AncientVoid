import { test, expect } from "vitest";
import { mkdir, mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { DEVICE_RULE_PORTS, readConfig } from "../src/config.ts";
import { createAccess, createDeviceAccess, deleteDeviceAccess, enroll, EntryError, listDeviceRules, missing, overwriteValue, ruleTarget, updateDeviceAccess, askUnlockSocket, type NewAccess } from "../src/enrollment.ts";

async function fixture(rules: object = { http: {} }, secrets = ""): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "av-enroll-"));
  await mkdir(join(dir, "mobile"));
  await writeFile(join(dir, "rules.json"), JSON.stringify(rules));
  await writeFile(join(dir, "secrets.env"), secrets);
  return dir;
}
const wipe = (dir: string) => rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });

const NEW: NewAccess = {
  name: "github-api", secret: "GITHUB_TOKEN", target: "https://api.github.com", paths: ["/repos"], header: "authorization",
  template: "Bearer {secret}", check: "/zen", reason: "Issues und PRs lesen", origin: "agent", value: "fixture-key",
};
const dienst = { port: 17390, upstream: "http://127.0.0.1:19000", secret: "DIENST_KEY" };

test("mobile enrollment only fills a missing, predefined secret once", async () => {
  const dir = await fixture({ http: { demo: { port: 17654, upstream: "https://example.org", secret: "DEMO_KEY", header: "authorization", value: "Bearer {secret}" } } });
  try {
    expect(await missing(dir)).toEqual(["DEMO_KEY"]);
    await expect(enroll(dir, "../foreign", "fixture")).rejects.toThrow();
    await expect(enroll(dir, "DEMO_KEY", "a\nB=2")).rejects.toThrow();
    const results = await Promise.allSettled(["first", "second"].map(value => enroll(dir, "DEMO_KEY", value)));
    expect(results.filter(result => result.status === "fulfilled")).toHaveLength(1);
    expect(["first", "second"]).toContain((await readConfig(dir)).secrets.get("DEMO_KEY"));
    expect(await missing(dir)).toEqual([]);
    await expect(enroll(dir, "DEMO_KEY", "replacement")).rejects.toThrow();
    await writeFile(join(dir, "secrets.env"), "DEMO_KEY=admin");
    expect((await readConfig(dir)).secrets.get("DEMO_KEY")).toBe("admin");
  } finally { await wipe(dir); }
});

test("AC-P124-3: a device creates rule and value, each once; the rule is in force on a port of the device range", async () => {
  const dir = await fixture({ http: { dienst } });
  try {
    expect(await createAccess(dir, NEW)).toEqual({ name: "github-api", port: DEVICE_RULE_PORTS.first });
    const config = await readConfig(dir);
    expect(config.rules.http.get("github-api")).toMatchObject({
      port: DEVICE_RULE_PORTS.first, secret: "GITHUB_TOKEN", header: "authorization", value: "Bearer {secret}", paths: ["/repos"], check: "/zen",
    });
    expect(config.rules.http.get("github-api")?.upstream.href).toBe("https://api.github.com/");
    expect(config.device).toEqual(["github-api"]);
    expect(config.deviceNotes).toEqual([]);
    expect(config.secrets.get("GITHUB_TOKEN")).toBe("fixture-key");
    expect(await missing(dir)).toEqual(["DIENST_KEY"]);
    // Created once: the same name again is refused, and nothing of the first changes.
    await expect(createAccess(dir, NEW)).rejects.toBeInstanceOf(EntryError);
    expect(config.secrets.get("GITHUB_TOKEN")).toBe("fixture-key");
    // The next access takes the next free port.
    expect(await createAccess(dir, { ...NEW, name: "zweites", secret: "ZWEITES_KEY" })).toEqual({ name: "zweites", port: DEVICE_RULE_PORTS.first + 1 });
  } finally { await wipe(dir); }
});

test("AC-P124-4: a name that is taken is refused and the existing rule stays as it was", async () => {
  const dir = await fixture({ http: { "github-api": { port: 17391, upstream: "https://alt.example.org", secret: "ALT_KEY" } } });
  try {
    await expect(createAccess(dir, NEW)).rejects.toThrow("gibt es schon");
    const config = await readConfig(dir);
    expect(config.rules.http.get("github-api")?.upstream.href).toBe("https://alt.example.org/");
    expect(config.rules.http.get("github-api")?.secret).toBe("ALT_KEY");
    expect(config.device).toEqual([]);
    expect(await readdir(join(dir, "mobile"))).toEqual([]);
    // The same holds for a rule another device added: its value is never replaced either.
    await createAccess(dir, { ...NEW, name: "erst", secret: "ERST_KEY", value: "eins" });
    await expect(createAccess(dir, { ...NEW, name: "erst", secret: "ANDERS_KEY", value: "zwei" })).rejects.toThrow("gibt es schon");
    expect((await readConfig(dir)).secrets.get("ERST_KEY")).toBe("eins");
    expect((await readConfig(dir)).secrets.has("ANDERS_KEY")).toBe(false);
  } finally { await wipe(dir); }
});

test("an existing value is never replaced: a proposal that names it is refused before anything is written", async () => {
  const dir = await fixture({}, "ALT_KEY=alter-wert\n");
  try {
    await expect(createAccess(dir, { ...NEW, secret: "ALT_KEY" })).rejects.toThrow("schon einen Wert");
    expect(await readdir(join(dir, "mobile"))).toEqual([]);
    expect((await readConfig(dir)).secrets.get("ALT_KEY")).toBe("alter-wert");
  } finally { await wipe(dir); }
});

test("the proposal passes the checks of rules.json: what fails names the field, never the value, and writes nothing", async () => {
  const dir = await fixture();
  try {
    const cases = [
      { target: "http://api.example.org" }, { target: "https://user:pass@api.github.com" }, { target: "https://api.github.com/v3" },
      { header: "host" }, { template: "{secret} und {secret}" }, { template: "Bearer" }, { paths: ["repos"] }, { paths: [] },
      { check: "zen" }, { secret: "1falsch" }, { name: "GitHub_Api" }, { value: "mit\nZeilenumbruch" }, { value: "  " },
    ];
    for (const over of cases) {
      const attempt = createAccess(dir, { ...NEW, ...over });
      await expect(attempt, JSON.stringify(over)).rejects.toSatisfy((err: unknown) => err instanceof EntryError && !err.message.includes("fixture-key") && !err.message.includes("Zeilenumbruch\n"));
      await attempt.catch(() => undefined);
    }
    expect(await readdir(join(dir, "mobile"))).toEqual([]);
  } finally { await wipe(dir); }
});

test("rules.json wins: a device rule of the same name is reported as superseded", async () => {
  const dir = await fixture({ http: { dienst } });
  try {
    await writeFile(join(dir, "mobile", "rule-dienst.json"), JSON.stringify({ reason: "anders", rule: { port: DEVICE_RULE_PORTS.first, upstream: "https://woanders.example.org", secret: "DIENST_KEY" } }));
    const config = await readConfig(dir);
    expect(config.rules.http.get("dienst")?.upstream.href).toBe("http://127.0.0.1:19000/");
    expect(config.device).toEqual([]);
    expect(config.deviceNotes).toEqual(["mobile/rule-dienst.json: überholt, rules.json gewinnt"]);
  } finally { await wipe(dir); }
});

test("a device rule that does not hold up is left out with its reason and does not block the entry form", async () => {
  const dir = await fixture({ http: { dienst } });
  try {
    const device = (name: string, rule: object) => writeFile(join(dir, "mobile", `rule-${name}.json`), JSON.stringify({ reason: "Test", rule }));
    await device("fremdes-feld", { port: DEVICE_RULE_PORTS.first, upstream: "https://api.example.org", secret: "A_KEY", extra: 1 });
    await device("ohne-port", { port: "kein" });
    await writeFile(join(dir, "mobile", "rule-kaputt.json"), "{");
    await device("ausserhalb", { port: 17391, upstream: "https://api.example.org", secret: "B_KEY" });
    await device("ohne-tls", { port: DEVICE_RULE_PORTS.first, upstream: "http://entfernt.example.org", secret: "C_KEY" });
    await writeFile(join(dir, "mobile", "regel-sonst.json"), JSON.stringify({ rule: { port: DEVICE_RULE_PORTS.first, upstream: "https://api.example.org", secret: "D_KEY" } }));
    const config = await readConfig(dir);
    expect([...config.rules.http.keys()]).toEqual(["dienst"]);
    expect(config.problems).toEqual([]);
    expect(config.deviceNotes).toEqual([
      "mobile/rule-ausserhalb.json: Port außerhalb 18500 bis 18599",
      "mobile/rule-fremdes-feld.json: unbekannte Felder: extra",
      "mobile/rule-kaputt.json: ist kein JSON",
      "mobile/rule-ohne-port.json: \"upstream\" fehlt oder ist ungültig",
      "mobile/rule-ohne-tls.json: \"upstream\" ohne TLS ist nur auf diesem Rechner erlaubt",
    ]);
    expect(await missing(dir)).toEqual(["DIENST_KEY"]);
  } finally { await wipe(dir); }
});

test("a port that another device rule already took retires the later one", async () => {
  const dir = await fixture({ http: { dienst } });
  try {
    const file = (name: string) => JSON.stringify({ rule: { port: DEVICE_RULE_PORTS.first, upstream: "https://api.example.org", secret: `${name.toUpperCase()}_KEY` } });
    await writeFile(join(dir, "mobile", "rule-eins.json"), file("eins"));
    await writeFile(join(dir, "mobile", "rule-zwei.json"), file("zwei"));
    const config = await readConfig(dir);
    expect(config.device).toEqual(["eins"]);
    expect(config.deviceNotes).toEqual([`mobile/rule-zwei.json: Port ${DEVICE_RULE_PORTS.first} ist schon vergeben`]);
    // A new access skips the port of the device rule in force.
    expect(await createAccess(dir, NEW)).toEqual({ name: "github-api", port: DEVICE_RULE_PORTS.first + 1 });
  } finally { await wipe(dir); }
});

test("admin tier: ssh, postgres and sudo device rules are created, listed, updated and deleted", async () => {
  const dir = await fixture();
  try {
    const ssh = await createDeviceAccess(dir, { kind: "ssh", name: "evo", reason: "SSH", origin: "hub", rule: { host: "evo.example.org", user: "silenttz", secret: "EVO_KEY" }, value: "ssh-key" });
    expect(ssh.kind).toBe("ssh");
    expect((await readConfig(dir)).rules.ssh.get("evo")?.host).toBe("evo.example.org");
    expect((await readConfig(dir)).secrets.get("EVO_KEY")).toBe("ssh-key");
    await createDeviceAccess(dir, { kind: "postgres", name: "db", reason: "DB", origin: "hub", rule: { host: "db.example.org", dbPort: 5432, user: "av", database: "av", secret: "DB_PASS" }, value: "db-pass" });
    expect((await readConfig(dir)).rules.postgres.get("db")?.port).toBe(DEVICE_RULE_PORTS.first);
    await createDeviceAccess(dir, { kind: "sudo", name: "restart", reason: "Dienst", origin: "hub", rule: { command: ["/usr/bin/systemctl", "--no-pager", "restart", "ancientvoid-broker"] } });
    expect((await readConfig(dir)).rules.sudo.get("restart")?.command).toEqual(["/usr/bin/systemctl", "--no-pager", "restart", "ancientvoid-broker"]);
    expect((await listDeviceRules(dir)).map(({ name, kind, rule, reason }) => [name, kind, ruleTarget(rule), reason])).toEqual([
      ["db", "postgres", "db.example.org:5432/av", "DB"],
      ["evo", "ssh", "silenttz@evo.example.org:22", "SSH"],
      ["restart", "sudo", "/usr/bin/systemctl --no-pager restart ancientvoid-broker", "Dienst"],
    ]);
    // Update keeps the kind and overwrites the value.
    await updateDeviceAccess(dir, "evo", { kind: "ssh", name: "evo", reason: "SSH", origin: "hub", rule: { host: "evo2.example.org", user: "silenttz", secret: "EVO_KEY" }, value: "new-key" });
    expect((await readConfig(dir)).rules.ssh.get("evo")?.host).toBe("evo2.example.org");
    expect((await readConfig(dir)).secrets.get("EVO_KEY")).toBe("new-key");
    await expect(updateDeviceAccess(dir, "evo", { kind: "postgres", name: "evo", reason: "x", origin: "hub", rule: { host: "h", user: "u", database: "d", secret: "S" }, value: "v" })).rejects.toBeInstanceOf(EntryError);
    await expect(updateDeviceAccess(dir, "fehlt", { kind: "ssh", name: "fehlt", reason: "x", origin: "hub", rule: { host: "h", user: "u", secret: "S" }, value: "v" })).rejects.toBeInstanceOf(EntryError);
    // Delete removes rule and value.
    expect(await deleteDeviceAccess(dir, "evo")).toEqual({ name: "evo", kind: "ssh" });
    expect((await readConfig(dir)).rules.ssh.has("evo")).toBe(false);
    expect((await readConfig(dir)).secrets.has("EVO_KEY")).toBe(false);
    // Overwrite only touches mobile/ values.
    await overwriteValue(dir, "DB_PASS", "rotiert");
    expect((await readConfig(dir)).secrets.get("DB_PASS")).toBe("rotiert");
    // A sudo rule that would hand out a root shell is refused.
    await expect(createDeviceAccess(dir, { kind: "sudo", name: "shell", reason: "x", origin: "hub", rule: { command: ["/bin/bash"] } })).rejects.toBeInstanceOf(EntryError);
  } finally { await wipe(dir); }
});

test("admin tier: a value stays while another rule needs it, and only values of this page are replaced", async () => {
  const dir = await fixture({ http: { dienst: { port: 17390, upstream: "http://127.0.0.1:19000", secret: "GETEILT" } } }, "FEST=aus-der-datei\n");
  try {
    await enroll(dir, "GETEILT", "gemeinsam");
    await writeFile(join(dir, "mobile", "rule-zwei.json"), JSON.stringify({ kind: "ssh", rule: { host: "h.example.org", user: "u", secret: "GETEILT" } }));
    await deleteDeviceAccess(dir, "zwei");
    expect((await readConfig(dir)).secrets.get("GETEILT")).toBe("gemeinsam");
    for (const name of ["FEST", "FEHLT", "../rules.json", "rule-zwei.json", ""]) await expect(overwriteValue(dir, name, "neu"), name).rejects.toBeInstanceOf(EntryError);
    for (const name of ["../../x", "fehlt", ""]) await expect(deleteDeviceAccess(dir, name), name).rejects.toBeInstanceOf(EntryError);
    expect((await readConfig(dir)).secrets.get("FEST")).toBe("aus-der-datei");
  } finally { await wipe(dir); }
});

test("admin tier: an update keeps port and value, and refuses another name for the value", async () => {
  const dir = await fixture();
  try {
    const rule = { upstream: "https://api.example.org", secret: "API_KEY", paths: ["/v1"] };
    await createDeviceAccess(dir, { kind: "http", name: "api", reason: "", origin: "hub", rule, value: "eins" });
    const port = (await readConfig(dir)).rules.http.get("api")!.port;
    await updateDeviceAccess(dir, "api", { kind: "http", name: "api", reason: "", origin: "hub", rule: { ...rule, paths: ["/v2"] } });
    const config = await readConfig(dir);
    expect(config.rules.http.get("api")).toMatchObject({ port, paths: ["/v2"] });
    expect(config.secrets.get("API_KEY")).toBe("eins");
    await expect(updateDeviceAccess(dir, "api", { kind: "http", name: "api", reason: "", origin: "hub", rule: { ...rule, secret: "ANDERER" } })).rejects.toBeInstanceOf(EntryError);
    expect(ruleTarget((await listDeviceRules(dir))[0]!.rule)).toBe("https://api.example.org");
  } finally { await wipe(dir); }
});

test("the password goes to the socket of the root unit; only its yes counts, silence is an error", async () => {
  const dir = await fixture();
  const path = join(dir, "unlock.sock");
  const asked: string[] = [];
  const server = createServer((socket) => socket.once("data", (line) => {
    asked.push(String(line));
    socket.end(String(line) === "Schlehe 1903\n" ? "ja\n" : String(line) === "stumm\n" ? "" : "nein\n");
  }));
  try {
    await new Promise<void>((resolve) => server.listen(path, resolve));
    const check = askUnlockSocket(path);
    expect(await check("Schlehe 1903")).toBe(true);
    expect(await check("falsch")).toBe(false);
    await expect(check("stumm")).rejects.toThrow("antwortet nicht");
    // A second line would be a second password; it is never sent.
    for (const bad of ["", "Schlehe 1903\nx", "x".repeat(513)]) expect(await check(bad)).toBe(false);
    expect(asked).toEqual(["Schlehe 1903\n", "falsch\n", "stumm\n"]);
    await expect(askUnlockSocket(join(dir, "fehlt.sock"))("x")).rejects.toThrow("ENOENT");
  } finally { server.close(); await wipe(dir); }
});

test("if the value cannot be stored, the new rule is taken back", async () => {
  const dir = await fixture();
  try {
    // Two accesses for the same key at once: one value wins, the loser leaves no rule behind.
    const results = await Promise.allSettled([createAccess(dir, NEW), createAccess(dir, { ...NEW, name: "zweites", value: "anderer" })]);
    expect(results.filter(result => result.status === "fulfilled")).toHaveLength(1);
    const names = [...(await readConfig(dir)).rules.http.keys()];
    expect(names).toHaveLength(1);
    expect((await readdir(join(dir, "mobile"))).sort()).toEqual([`rule-${names[0]}.json`, "GITHUB_TOKEN"].sort());
  } finally { await wipe(dir); }
});
