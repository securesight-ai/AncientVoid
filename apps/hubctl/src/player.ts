/** EPIC-P104 T104.4 — `hubctl player …` gegen die Player-Routen (ADR-0147). */

import { api } from "./api.ts";

interface PlayerStatusResponse {
  status: { status: string; capabilities: string[]; device: string };
  snapshot: unknown;
}

interface PasteRecord {
  id: string;
  url: string;
  at: string;
  ok: boolean;
  detail?: string;
}

function usage(): never {
  console.error(`hubctl player — Medien-Hub-Brücke zu cliamp (EPIC-P104, ADR-0147)

  hubctl player status                      Zustand der Brücke (Fähigkeiten, Gerät) + Snapshot
  hubctl player tabs                        Registry der Medien-Tabs
  hubctl player paste <url>               URL an die Brücke senden (cliamp://-Schema)
  hubctl player call <op> [json]          Fähigkeit durchs Kontroll-Fenster aufrufen
  hubctl player pastes                      letzte Pastes (K7-Historie)

Exit 0 · 2 Fehler (Hub nicht erreichbar, Antwort abgelehnt).`);
  process.exit(2);
}

export async function playerCommand(args: string[]): Promise<void> {
  const sub = args[0] ?? usage();
  if (sub === "status") {
    const s = await api<PlayerStatusResponse>("/api/player");
    console.log(`status=${s.status.status} device=${s.status.device}`);
    console.log(`capabilities=${s.status.capabilities.join(", ") || "-"}`);
    if (s.snapshot !== null) console.log(`snapshot=${JSON.stringify(s.snapshot)}`);
    return;
  }
  if (sub === "tabs") {
    const tabs = await api<{ id: string; labelKey: string; kind: string; order: number }[]>("/api/player/tabs");
    for (const t of tabs) console.log(`${String(t.order).padStart(3)}  ${t.kind.padEnd(6)} ${t.id}  ${t.labelKey}`);
    return;
  }
  if (sub === "paste") {
    const url = args[1] ?? usage();
    const res = await api<{ ok: boolean; record: PasteRecord }>("/api/player/paste", { method: "POST", body: JSON.stringify({ url }) });
    console.log(`${res.record.ok ? "ok" : "fehler"} ${res.record.url}${res.record.detail ? ` (${res.record.detail})` : ""}`);
    return;
  }
  if (sub === "call") {
    const op = args[1] ?? usage();
    const params = args[2] ? JSON.parse(args[2]) : {};
    const res = await api<{ ok: boolean; result?: unknown }>("/api/player/call", { method: "POST", body: JSON.stringify({ op, params }) });
    console.log(JSON.stringify(res.result ?? res));
    return;
  }
  if (sub === "pastes") {
    const recs = await api<PasteRecord[]>("/api/player/pastes");
    for (const rec of recs) console.log(`${rec.at}  ${rec.ok ? "ok  " : "FAIL"} ${rec.url}${rec.detail ? `  (${rec.detail})` : ""}`);
    return;
  }
  usage();
}
