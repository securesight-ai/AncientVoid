#!/usr/bin/env node
// BUG-0347: Stand-in für einen Agenten-Zug, der so lange läuft, bis die Prüfung ihn freigibt —
// die Datei `e2e-turn-go` im Projektverzeichnis (die der Stand-in wieder entfernt). So prüft die
// E2E die Oberfläche, während der Zug noch läuft, ohne ein Sekundenfenster zu treffen (BUG-0163).
import { execFileSync } from "node:child_process";
import { existsSync, rmSync } from "node:fs";
import { join } from "node:path";

const prompt = process.argv.at(-1) ?? "";
const go = join(process.cwd(), "e2e-turn-go");
const until = Date.now() + 50_000;
while (!existsSync(go)) {
  if (Date.now() > until) {
    console.error("ralph-agent-slow: keine Freigabe — e2e-turn-go fehlt");
    process.exit(2);
  }
  await new Promise((resolve) => setTimeout(resolve, 100));
}
rmSync(go);
try {
  execFileSync(process.execPath, [join(import.meta.dirname, "ralph-agent.mjs"), prompt], { stdio: "inherit" });
} catch (err) {
  process.exit(err.status ?? 1);
}
