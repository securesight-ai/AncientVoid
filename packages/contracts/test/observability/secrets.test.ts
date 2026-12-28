import { describe, expect, it } from "vitest";
import { SECRET_MARK, SecretGuard } from "../../src/observability/secrets.ts";

// Erfundene Werte. Tokenförmige Proben entstehen zur Laufzeit, damit `check:secrets` sie nicht meldet.
const PW = "kranich";
const token = (prefix: string, n = 40): string => prefix + "a1B2".repeat(n / 4);

describe("SecretGuard (BUG-0320)", () => {
  it.each([
    `Sudo pw ist temporär ${PW} bitte nutze es`,
    `sudo-passwort: ${PW}`,
    `Das Passwort für den Server ist ${PW}.`,
    `Kennwort = "${PW}"`,
    `the temporary sudo password is ${PW}`,
    `sudo pw ${PW}9 und weiter`,
  ])("entfernt ein im Klartext genanntes Passwort: %s", (text) => {
    const out = new SecretGuard().redact(text, { fromUser: true });
    expect(out).toContain(SECRET_MARK);
    expect(out).not.toContain(PW);
  });

  it("merkt sich den Wert und entfernt ihn auch ohne Stichwort", () => {
    const guard = new SecretGuard();
    guard.redact(`Sudo pw ist ${PW}`, { fromUser: true });
    expect(guard.redact(`Der Nutzer gab mir "${PW}" mit.`)).toBe(`Der Nutzer gab mir "${SECRET_MARK}" mit.`);
    expect(guard.redact(`Zeile\\n${PW}\\n`)).not.toContain(PW);
    // Nur als ganzes Wort — Wortteile bleiben lesbar.
    expect(guard.redact(`${PW}nest`)).toBe(`${PW}nest`);
  });

  it.each([
    `printf '${PW}\\n' | sudo -S -v`,
    `printf '${PW}\\n/dev/sdz\\n' | sudo -S -p '' bash x.sh`,
    `echo ${PW} | sudo -S swapoff /swap`,
    `printf '%s\\n' "${PW}" | sudo -p '' -S id`,
    `{"command":"echo \\"${PW}\\" | sudo -S id"}`,
    `sudo -S id <<< '${PW}'`,
    `sshpass -p '${PW}' ssh host`,
    `printf '\\nSUDO_PASSWORD=${PW}\\n' >> .env`,
    `set SERVER_PASSWORD=${PW}`,
  ])("erkennt die Verwendung in einem Befehl: %s", (command) => {
    const guard = new SecretGuard();
    expect(guard.redact(command)).not.toContain(PW);
    expect(guard.redact(`danach ${PW}`)).not.toContain(PW);
  });

  it.each([
    token("gh" + "p_"),
    token("glpat" + "-", 24),
    token("sk" + "-ant-"),
    "Authorization: Bearer " + token(""),
    `postgres://dienst:${PW}@db.local/x`,
    `export API_TOKEN=${token("")}`,
    ["-----BEGIN ", "PRIVATE KEY-----\nQUJD\n-----END ", "PRIVATE KEY-----"].join(""),
  ])("entfernt tokenförmige Geheimnisse (%#)", (text) => {
    expect(new SecretGuard().redact(`vorher ${text} nachher`)).toContain(SECRET_MARK);
  });

  it.each([
    "Das Passwort ist falsch, bitte prüfen.",
    "The password is required for this step.",
    "Passwort vergessen? Der Login ist abgelaufen.",
    "echo hallo | grep sudo",
    'echo "$PW" | sudo -S id',
    "SUDO_PASSWORD=$SUDO_PASSWORD",
    "Token-Zahl: 12000, API_KEY=<dein-key>",
    "https://example.org:443/pfad@x",
  ])("lässt normalen Text unberührt: %s", (text) => {
    expect(new SecretGuard().redact(text, { fromUser: true })).toBe(text);
  });

  it("wertet freie Sätze nur in Nutzertext als Passwortnennung", () => {
    const code = "password: z.string()";
    expect(new SecretGuard().redact(code)).toBe(code);
  });

  it("schwärzt geschachtelte Werte und Passwort-Felder", () => {
    const out = new SecretGuard().redactValue({ a: [{ cmd: `echo ${PW} | sudo -S id` }], password: "x1y2z3", n: 3 });
    expect(JSON.stringify(out)).not.toContain(PW);
    expect(out).toMatchObject({ password: SECRET_MARK, n: 3 });
  });

  it("lässt Werte, die sich selbst serialisieren, wie sie geschrieben würden", () => {
    const at = new Date("2026-01-02T03:04:05Z");
    expect(new SecretGuard().redactValue({ at })).toEqual({ at: at.toISOString() });
  });

  it("bleibt auch auf bösartigen Eingaben schnell", () => {
    const guard = new SecretGuard();
    const started = performance.now();
    for (const part of ["eyJ-", "a.", "passwort ist ", "-----BEGIN PRIVATE " + "KEY----- ", "a://b:"]) guard.redact(part.repeat(Math.ceil(200_000 / part.length)), { fromUser: true });
    expect(performance.now() - started).toBeLessThan(4000);
  });

  it("mask hält die Byte-Länge, damit gelesene Offsets gültig bleiben", () => {
    const guard = new SecretGuard();
    const line = `{"t":"Überprüfung","cmd":"echo ${PW} | sudo -S id"}`;
    const out = guard.mask(line);
    expect(Buffer.byteLength(out)).toBe(Buffer.byteLength(line));
    expect(out).not.toContain(PW);
    expect(JSON.parse(out)).toBeTruthy();
  });

  it("mask kann Nutzertext-Regeln nicht auf Dateiinhalte anwenden, kennt aber Gelerntes", () => {
    const guard = new SecretGuard();
    guard.redact(`Sudo pw ist ${PW}`, { fromUser: true });
    expect(guard.mask(`out: ${PW}`)).toBe(`out: ${"*".repeat(PW.length)}`);
  });
});

describe("SecretGuard: hinterlegte Werte (EPIC-P97)", () => {
  const stored = 'Ab3"x\\y z/9?';

  it("entfernt hinterlegte Werte überall, auch ohne Wortgrenze, in JSON und in URLs", () => {
    const guard = new SecretGuard();
    guard.protect(stored);
    for (const text of [`vor${stored}nach`, JSON.stringify({ command: stored }), `https://h/?k=${encodeURIComponent(stored)}`]) {
      const out = guard.redact(text);
      expect(out).toContain(SECRET_MARK);
      for (const form of [stored, JSON.stringify(stored).slice(1, -1), encodeURIComponent(stored)]) expect(out).not.toContain(form);
    }
  });

  it("entfernt kurze Werte nur als ganzes Wort und übergeht Winzlinge", () => {
    const guard = new SecretGuard();
    guard.protect("elster");
    guard.protect("ab1");
    expect(guard.redact("elster elsternest ab1")).toBe(`${SECRET_MARK} elsternest ab1`);
  });
});

describe("SecretGuard: Wissensstand (ADR-0174)", () => {
  it("wächst, wenn ein neuer Wert gelernt oder hinterlegt wird", () => {
    const guard = new SecretGuard();
    const start = guard.generation;
    guard.redact(`echo ${PW} | sudo -S id`);
    expect(guard.generation).toBe(start + 1);
    guard.protect("kiwitz1a");
    expect(guard.generation).toBe(start + 2);
  });

  it("bleibt bei einem bekannten, zu kurzen oder gewöhnlichen Wort", () => {
    const guard = new SecretGuard();
    guard.redact(`echo ${PW} | sudo -S id`);
    const start = guard.generation;
    guard.redact(`echo ${PW} | sudo -S id`);
    guard.protect("kiwitz1a");
    const hinterlegt = guard.generation;
    guard.protect("kiwitz1a");
    guard.protect("ab1");
    guard.redact("Das Passwort ist falsch, bitte prüfen.", { fromUser: true });
    expect(hinterlegt).toBe(start + 1);
    expect(guard.generation).toBe(hinterlegt);
  });
});
