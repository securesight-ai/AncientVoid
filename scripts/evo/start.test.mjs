import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync, readFileSync, chmodSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "vitest";
import { ids } from "./catalog.mjs";

const script = fileURLToPath(new URL("./start.sh", import.meta.url));

function stubs(log) {
  const dir = mkdtempSync(join(tmpdir(), "evo-start-stubs-"));
  writeFileSync(
    join(dir, "systemctl"),
    `#!/usr/bin/env bash\necho "systemctl $*" >> "${log}"\n[ "$2" = start ]\n`,
  );
  writeFileSync(
    join(dir, "av-zugang"),
    `#!/usr/bin/env bash\necho "av-zugang $*" >> "${log}"\nexit 0\n`,
  );
  writeFileSync(
    join(dir, "curl"),
    [
      "#!/usr/bin/env bash",
      `echo "curl $*" >> "${log}"`,
      `printf '%s\\n' '{"line":"stub"}'`,
      // Mit STUB_ERROR scheitert ausgerechnet Qwen4, wie neben laufendem Halogen.
      `if [[ -n "\${STUB_ERROR:-}" && "$*" == *'"model":"qwen4-35b"'* ]]; then`,
      `  printf '{"error":"%s"}\\n' "$STUB_ERROR"`,
      "else",
      `  printf '%s\\n' '{"ready":true}'`,
      "fi",
      "",
    ].join("\n"),
  );
  for (const f of ["systemctl", "av-zugang", "curl"]) chmodSync(join(dir, f), 0o755);
  return dir;
}

function run(args, env = {}) {
  const log = join(mkdtempSync(join(tmpdir(), "evo-start-log-")), "calls.log");
  const dir = stubs(log);
  try {
    const out = execFileSync("bash", [script, ...args], {
      encoding: "utf8",
      env: { ...process.env, PATH: `${dir}:${process.env.PATH}`, LOG: log, ...env },
    });
    return { out, log, status: 0 };
  } catch (error) {
    return { out: String(error.stdout), err: String(error.stderr), log, status: error.status };
  }
}

test("Startskript hebt Bridge und Pool-Dienst und wärmt die Optimalkonfiguration", () => {
  const { log, status, out } = run([]);
  const calls = readFileSync(log, "utf8");
  expect(status).toBe(0);
  expect(out).toContain("Fertig: Modelle laufen und bleiben fünf Minuten im Pool.");
  expect(calls).toContain("systemctl --user start ancientvoid-evo");
  expect(calls).toContain("av-zugang ssh evo");
  // Optimalkonfiguration nach Messlauf 2026-12-23: Qwen4 + Muse, beide im 96-GiB-Budget.
  expect(calls).toContain(`/v1/warm`);
  expect(calls).toContain('"model":"qwen4-35b"');
  expect(calls).toContain('"model":"muse-glimmer-1.5-30b-uncensored"');
  expect(calls).toContain("Authorization: Bearer ancientvoid-local");
});

test("Unbekanntes Modell im Startskript scheitert laut", () => {
  const { status, err } = run(["gibt-es-nicht", ...ids]);
  expect(status).not.toBe(0);
  expect(err).toContain("Unbekanntes Modell: gibt-es-nicht");
});

test("Argumente bestimmen die gewärmten Modelle", () => {
  const { log } = run(["gemma-4-12b"]);
  const calls = readFileSync(log, "utf8");
  expect(calls).toContain('"model":"gemma-4-12b"');
  expect(calls).not.toContain('"model":"qwen4-35b"');
});

test("Ein nicht geladenes Modell nennt den Grund und lässt das Skript mit 1 enden", () => {
  const { out, status } = run([], { STUB_ERROR: "Evo: Zu wenig Grafikspeicher für Qwen4 35B A3B" });
  expect(status).toBe(1);
  expect(out).toContain("Nicht geladen: qwen4-35b — Evo: Zu wenig Grafikspeicher für Qwen4 35B A3B");
  expect(out).toContain("Läuft: muse-glimmer-1.5-30b-uncensored");
  expect(out).not.toContain("Fertig:");
});
