import { LOOP_DARK_MODE, type LoopCapabilities } from "@ancientvoid/contracts";
import { PSTACK_PROFILE } from "./pstack.ts";

/** Was ralph-hub dem Hub über sich sagt: Betriebsarten, Gates und die Optionen des Start-Dialogs. */
export const buildCapabilities = (defaultMaxTurns: number): LoopCapabilities => ({
  agents: "hub",
  intake: ["prompt", "backlog"],
  modes: ["goal-gate", LOOP_DARK_MODE],
  riskyModes: [LOOP_DARK_MODE],
  orchestrators: [],
  controls: ["pause", "resume"],
  gates: ["verify", "review", "ci", "merge"],
  asks: "none",
  options: [
    { key: "target", label: "Ziel (Epic, Aufgabe, Bug, ADR oder neuer Kurzname)", kind: "target", required: true, placeholder: "aus der Liste wählen oder z. B. EPIC-P54, T54.1, BUG-0170, ADR-0141, export-csv" },
    { key: "command", label: "Agenten-Befehl (Prompt als {prompt} oder letztes Argument)", kind: "text", required: true, placeholder: "claude -p {prompt} · codex exec {prompt} · pi {prompt}" },
    { key: "maxTurns", label: "Turn-Limit", kind: "text", placeholder: String(defaultMaxTurns) },
    { key: "existing", label: "Dark: früherer Lauf am Ziel", kind: "select", choices: [{ value: "continue", label: "weiterführen" }, { value: "fresh", label: "neu beginnen" }] },
    { key: "defined", label: "Dark: Auftrag, Aufgaben, Abnahmekriterien und alle Freigaben sind in Epic/Ticket/PRD festgelegt und abgesegnet", kind: "toggle" },
    { key: "profile", label: "Arbeitsweise (nur dark)", kind: "select", choices: [{ value: "none", label: "Repo-Skills (ohne pstack)" }, { value: PSTACK_PROFILE, label: "pstack (gepinnt, nur dieser Loop)" }] },
  ],
});
