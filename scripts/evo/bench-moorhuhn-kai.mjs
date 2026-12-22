#!/usr/bin/env node
// Moorhuhn-Lauf nach dem Protokoll von benchmark.securesight.ai (#mitmachen):
// leerer Ordner "moorhuhn", der unveränderte Auftragstext (SHA-256 cb902a5d…), Pi, Reasoning xhigh,
// keine Zeitgrenze, keine Hilfe. Bricht Pi mit "length" oder Fehler ab, folgt "weiter" (wird gezählt,
// im Formular von Kai ebenfalls anzugeben). Danach npm install/build/test als Zusatzangabe.
// Aufruf: node bench-moorhuhn-kai.mjs --provider bench --ext bench-provider.mjs --model ID --prompt moorhuhn.txt --out DIR
//         [--thinking xhigh] [--max-weiter 5] [--cap 50400]
import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync, readFileSync, existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
const { values: o } = parseArgs({ options: { provider: { type: "string" }, ext: { type: "string" }, model: { type: "string" }, prompt: { type: "string" }, out: { type: "string" }, thinking: { type: "string", default: "xhigh" }, "max-weiter": { type: "string", default: "5" }, cap: { type: "string", default: "50400" } } });
const text = readFileSync(o.prompt, "utf8");
const sha = createHash("sha256").update(text).digest("hex");
if (!sha.startsWith("cb902a5d")) { console.error("Auftragstext weicht von Kais Fassung ab: " + sha); process.exit(2); }
const slug = o.model.replace(/[^\w.-]/g, "_");
const base = join(o.out, slug);
const dir = join(base, "moorhuhn");
if (existsSync(dir) && readdirSync(dir).length) { console.error("Ordner moorhuhn ist nicht leer"); process.exit(3); }
mkdirSync(dir, { recursive: true });
const sess = join(base, "pi-session");
mkdirSync(sess, { recursive: true });
const t0 = performance.now();
const tot = { turns: 0, tools: 0, input: 0, output: 0, cacheRead: 0 };
const stops = [];
let weiter = 0, killed = false, last = null;
const events = [];
async function lauf(prompt, cont) {
  const args = ["-p", "--mode", "json", "--session-dir", sess, "--no-context-files", "--no-skills", "--no-extensions", "-e", o.ext, "--model", `${o.provider}/${o.model}`, "--thinking", o.thinking];
  if (cont) args.push("-c");
  args.push(prompt);
  const child = spawn("pi", args, { cwd: dir, stdio: ["ignore", "pipe", "pipe"] });
  const timer = setTimeout(() => { killed = true; child.kill("SIGKILL"); }, Math.max(1, Number(o.cap) - (performance.now() - t0) / 1000) * 1000);
  let buf = "";
  child.stdout.on("data", (b) => {
    buf += b; let i;
    while ((i = buf.indexOf("\n")) >= 0) {
      const l = buf.slice(0, i); buf = buf.slice(i + 1);
      let j; try { j = JSON.parse(l); } catch { continue; }
      if (j.type === "tool_execution_start") tot.tools++;
      if (j.type === "message_end" && j.message?.role === "assistant") {
        const u = j.message.usage ?? {};
        tot.turns++; tot.input += u.input ?? 0; tot.output += u.output ?? 0; tot.cacheRead += u.cacheRead ?? 0;
        last = { stop: j.message.stopReason, fehler: j.message.errorMessage ?? null };
        stops.push(last.stop);
        events.push({ tS: +((performance.now() - t0) / 1000).toFixed(0), stop: last.stop, out: u.output ?? 0 });
      }
    }
  });
  let err = ""; child.stderr.on("data", (b) => (err += b));
  await new Promise((r) => child.on("close", r));
  clearTimeout(timer);
  return err.trim().slice(-300);
}
let err = await lauf(text, false);
while (!killed && last && last.stop !== "stop" && weiter < Number(o["max-weiter"])) {
  weiter++;
  err = await lauf("weiter", true);
}
const wallS = +((performance.now() - t0) / 1000).toFixed(0);
const run = (cmd, t = 900) => { const r = spawnSync("bash", ["-c", cmd], { cwd: dir, timeout: t * 1000, encoding: "utf8" }); return { ok: r.status === 0, tail: ((r.stdout ?? "") + (r.stderr ?? "")).slice(-400) }; };
const pj = run("test -f package.json");
const inst = pj.ok ? run("npm install --no-audit --no-fund 2>&1 | tail -3") : { ok: false };
const build = inst.ok ? run("npm run build") : { ok: false };
const test = inst.ok ? run("npm run test -- --run 2>&1") : { ok: false };
const loc = run("find . -path ./node_modules -prune -o -path ./dist -prune -o -type f \\( -name '*.ts' -o -name '*.js' -o -name '*.css' -o -name '*.html' \\) -print | xargs cat 2>/dev/null | wc -l");
const files = run("find . -path ./node_modules -prune -o -path ./dist -prune -o -type f -print | wc -l");
const res = { modell: o.model, protokoll: "benchmark.securesight.ai#mitmachen", promptSha256: sha, thinking: o.thinking, wallS, deckelS: Number(o.cap), deckelErreicht: killed, weiterNachrichten: weiter, ...tot, letzterStop: last?.stop, letzterFehler: last?.fehler ?? (err || null), stops: stops.slice(-12), packageJson: pj.ok, npmInstall: inst.ok, build: build.ok, tests: test.ok, quellzeilen: Number(loc.tail.trim()) || 0, dateien: Number(files.tail.trim()) || 0, buildAuszug: build.tail, testAuszug: test.tail, verlauf: events };
writeFileSync(join(base, "lauf.json"), JSON.stringify(res, null, 2));
console.error(JSON.stringify({ ...res, verlauf: undefined, buildAuszug: undefined, testAuszug: undefined }));
