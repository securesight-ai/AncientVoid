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
    `#!/usr/bin/env bash\necho "curl $*" >> "${log}"\nprintf '%s\\n' '{"line":"stub"}' '{"ready":true}'\n`,
  );
  for (const f of ["systemctl", "av-zugang", "curl"]) chmodSync(join(dir, f), 0o755);
  return dir;
}

function run(args) {
  const log = join(mkdtempSync(join(tmpdir(), "evo-start-log-")), "calls.log");
  const dir = stubs(log);
  const out = execFileSync("bash", [script, ...args], {
    encoding: "utf8",
    env: { ...process.env, PATH: `${dir}:${process.env.PATH}`, LOG: log },
  });
  return { out, log };
}

test("Startskript hebt Bridge und Pool-Dienst und wärmt die Optimalkonfiguration", () => {
  const { log } = run([]);
  const calls = readFileSync(log, "utf8");
  expect(calls).toContain("systemctl --user start ancientvoid-evo");
  expect(calls).toContain("av-zugang ssh evo");
  // Optimalkonfiguration nach Messlauf 2026-12-23: Qwen4 + Muse, beide im 96-GiB-Budget.
  expect(calls).toContain(`/v1/warm`);
  expect(calls).toContain('"model":"qwen4-35b"');
  expect(calls).toContain('"model":"muse-glimmer-1.5-30b-uncensored"');
  expect(calls).toContain("Authorization: Bearer ancientvoid-local");
});

test("Unbekanntes Modell im Startskript scheitert laut", () => {
  expect(() => run(["gibt-es-nicht", ...ids])).toThrow();
});

test("Argumente bestimmen die gewärmten Modelle", () => {
  const { log } = run(["gemma-4-12b"]);
  const calls = readFileSync(log, "utf8");
  expect(calls).toContain('"model":"gemma-4-12b"');
  expect(calls).not.toContain('"model":"qwen4-35b"');
});
