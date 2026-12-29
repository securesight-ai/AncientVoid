import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ExternalReadings } from "../../packages/contracts/src/hostmetrics/external.ts";
import { fetchOverSsh, latestRows, remoteQuote, sshArguments, toReadings } from "./powermeter.mjs";

const report = { std_tag: 1.5, kosten_tag: 0.43, ct_kwh: 29.87, je_geraet: { pc: { wh_tag: 120 }, nas: { wh_tag: 0 } } };
const csv = "zeit,geraet,quelle,sekunden,watt\r\n2026-12-29 10:00,pc,cpu,60.0,30.0\r\n2026-12-29 10:01,pc,cpu,60.0,42.0\r\nkaputt\r\n";

describe("powermeter-Brücke", () => {
  it("nimmt je Quelle die jüngste Zeile", () => {
    expect(latestRows(csv)).toEqual([{ time: "2026-12-29 10:01", device: "pc", source: "cpu", watts: 42 }]);
  });

  it("schreibt das Format des Hubs und nennt Geräte ohne frische Messung", () => {
    const out = ExternalReadings.parse(toReadings(report, csv));
    expect(out.points.find((p) => p.key === "pc:cpu:watts")?.value).toBe(42);
    expect(out.points.find((p) => p.key === "cost_today")?.value).toBe(0.43);
    expect(out.points.find((p) => p.key === "nas:watts")).toMatchObject({ value: null, reason: "keine Messung in den letzten 5 Minuten" });
  });

  it("zeigt ohne Messzeit heute keine 0", () => {
    const out = toReadings({ ...report, std_tag: 0 }, "");
    expect(out.points.find((p) => p.key === "cost_today")?.value).toBeNull();
  });
});

/** Ein gefaktes ssh: protokolliert seine Argumente in $PM_FAKE_LOG und spielt einen Fall. */
function fakeSsh(fall) {
  const dir = mkdtempSync(join(tmpdir(), "pm-ssh-"));
  const file = join(dir, "ssh");
  const body = {
    ok: `
const remote = process.argv.at(-1);
if (process.env.PM_FAKE_LOG) require("node:fs").appendFileSync(process.env.PM_FAKE_LOG, JSON.stringify(process.argv.slice(2)) + "\\n");
if (remote.endsWith(" report --json")) process.stdout.write(JSON.stringify({ std_tag: 1, kosten_tag: 0.02, ct_kwh: 29.87, je_geraet: { bmax: { wh_tag: 70 } } }));
else if (remote.includes(" export --since ")) process.stdout.write("zeit,geraet,quelle,sekunden,watt\\n2026-12-29 22:51,bmax,cpu,60.0,7.6\\n");
else { process.stderr.write("ungueltig"); process.exit(1); }
`,
    fehler: `process.stderr.write("Permission denied (publickey).\\n"); process.exit(1);`,
    leer: `process.stdout.write("  \\n");`,
    haengt: `setTimeout(() => {}, 10_000);`,
  }[fall];
  writeFileSync(file, `#!/usr/bin/env node\n${body}\n`);
  chmodSync(file, 0o755);
  return { sshProgram: file, aufraeumen: () => rmSync(dir, { recursive: true, force: true }) };
}

describe("powermeter-Brücke über ssh (bmax)", () => {
  it("ruft die zwei Lese-Kommandos ohne PTY, mit festen Optionen und dem Zeitpunkt in Anführungszeichen", async () => {
    const log = join(tmpdir(), `pm-ssh-log-${process.pid}`);
    rmSync(log, { force: true });
    process.env.PM_FAKE_LOG = log;
    const fake = fakeSsh("ok");
    try {
      const out = await fetchOverSsh({ target: "u@h", identity: "/k/p", prefix: ["--data", "/d"], since: "2026-12-29 22:50", sshProgram: fake.sshProgram });
      expect(out.report.je_geraet.bmax.wh_tag).toBe(70);
      const points = ExternalReadings.parse(toReadings(out.report, out.csv)).points;
      expect(points.find((p) => p.key === "bmax:cpu:watts")?.value).toBe(7.6);
      const aufrufe = readFileSync(log, "utf8").trim().split("\n").map((l) => JSON.parse(l)).sort();
      expect(aufrufe[0]).toEqual([
        "-T", "-o", "BatchMode=yes", "-o", "ConnectTimeout=8", "-o", "LogLevel=ERROR",
        "-i", "/k/p", "-o", "IdentitiesOnly=yes", "-o", "IdentityAgent=none", "--", "u@h",
        'powermeter --data /d export --since "2026-12-29 22:50"',
      ]);
      expect(aufrufe[1].at(-1)).toBe("powermeter --data /d report --json");
      expect(aufrufe.flat().some((a) => /^(?:-t|-tt)$/.test(a))).toBe(false);
    } finally {
      delete process.env.PM_FAKE_LOG;
      fake.aufraeumen();
      rmSync(log, { force: true });
    }
  });

  it.each([
    ["Fehler von ssh", "fehler", /Permission denied/],
    ["leere Ausgabe", "leer", /leere Ausgabe/],
    ["Zeitgrenze", "haengt", /Zeitgrenze überschritten/],
  ])("meldet %s als Fehler der Quelle", async (_, fall, meldung) => {
    const fake = fakeSsh(fall);
    try {
      await expect(fetchOverSsh({ target: "u@h", since: "2026-12-29 22:50", sshProgram: fake.sshProgram, timeoutMs: 400 })).rejects.toThrow(meldung);
    } finally {
      fake.aufraeumen();
    }
  });

  it("ohne Identität keine Schlüsseloptionen; nur Werte mit Leerzeichen bekommen Anführungszeichen", () => {
    const args = sshArguments({ target: "u@h", remote: "r" });
    expect(args).not.toContain("-i");
    expect(args.slice(0, 2)).toEqual(["-T", "-o"]);
    expect(args.slice(-3)).toEqual(["--", "u@h", "r"]);
    expect(remoteQuote("2026-12-29 22:50")).toBe('"2026-12-29 22:50"');
    expect(remoteQuote("--data")).toBe("--data");
  });
});
