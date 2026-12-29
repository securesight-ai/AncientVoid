import { laufFaellig } from "../domain/traum-fix.ts";
import { readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { PaketCheck, paketTitel, type PaketCheckUpdate, type NotificationDraft } from "@ancientvoid/contracts";

const lockfile = z.object({ packages: z.record(z.string(), z.object({
  version: z.string().optional(), resolved: z.string().optional(), deprecated: z.string().optional(),
})) });
const antwort = z.object({ results: z.array(z.object({
  vulns: z.array(z.object({ id: z.string().regex(/^[\w.-]{1,120}$/) })).optional(),
  next_page_token: z.never().optional(),
}).strict()) });

async function befunde(lock: unknown, fragen: null | ((body: string) => Promise<Response>)) {
  const pakete = new Map<string, { name: string; version: string }>();
  const issues = new Map<string, { paket: string; hinweis: string }>();
  for (const p of Object.values(lockfile.parse(lock).packages)) {
    // Nur öffentliche Tarball-Namen, nie Workspace-Pfade, URLs oder private Registries.
    const name = /^https:\/\/registry\.npmjs\.org\/((?:@[\w.-]+\/)?[\w.-]+)\/-\//.exec(p.resolved ?? "")?.[1];
    if (!name || !p.version || !/^[\w.+-]{1,100}$/.test(p.version)) continue;
    const paket = name + "@" + p.version;
    pakete.set(paket, { name, version: p.version });
    if (p.deprecated) issues.set(paket + ":deprecated", { paket, hinweis: "deprecated" });
  }
  if (!pakete.size) throw new Error("Keine öffentlichen npm-Pakete im Lockfile");
  if (!fragen) return issues;
  const alle = [...pakete.entries()];
  for (let i = 0; i < alle.length; i += 500) {
    const block = alle.slice(i, i + 500);
    const queries = block.map(([, p]) => ({ package: { name: p.name, ecosystem: "npm" }, version: p.version }));
    const response = await fragen(JSON.stringify({ queries }));
    if (!response.ok) throw new Error("OSV HTTP " + response.status);
    const { results } = antwort.parse(await response.json());
    if (results.length !== block.length) throw new Error("OSV unvollständig");
    results.forEach((result, index) => {
      const paket = block[index]![0];
      for (const { id } of result.vulns ?? []) issues.set(paket + ":" + id, { paket, hinweis: id });
    });
  }
  return issues;
}

export function createPaketCheck(deps: {
  dir: string;
  lock(): unknown;
  fragen(body: string): Promise<Response>;
  melden(draft: NotificationDraft): void;
  modelle(): Promise<string[]>;
  github(): Promise<(titel: string) => Promise<number | null>>;
  erklaeren(modell: string, liste: string[]): Promise<string>;
}) {
  const path = join(deps.dir, "paket-check.json");
  const initial: PaketCheck = { enabled: false, stunde: 3, quelle: "osv", modell: "", datum: null, checkedAt: null, failed: false, issues: [] };
  function read(): PaketCheck {
    try {
      const raw = JSON.parse(readFileSync(path, "utf8"));
      // Die alte Fassung speicherte auch ohne Einwilligung enabled=true.
      return PaketCheck.parse("quelle" in raw ? raw : { ...initial, ...raw, enabled: false });
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
      return initial;
    }
  }
  function write(state: PaketCheck) {
    const tmp = path + "." + crypto.randomUUID();
    writeFileSync(tmp, JSON.stringify(state), { mode: 0o600, flag: "wx" });
    renameSync(tmp, path);
    return state;
  }
  let revision = 0;
  async function save(update: PaketCheckUpdate) {
    const erstellen = "ja" in update && update.ja ? await deps.github() : null;
    const state = read();
    if (!("ja" in update)) {
      revision++;
      return write(PaketCheck.parse({ ...state, ...update }));
    }
    const match = (i: PaketCheck["issues"][number]) => i.id === update.id && i.seit === update.seit;
    const issue = state.issues.find(match);
    if (!issue || issue.entscheidung !== undefined) return state;
    // Vor dem POST reservieren. Nach unklarer Antwort nie still erneut veröffentlichen.
    issue.entscheidung = update.ja ? "unklar" : "nein";
    write(state);
    if (!erstellen) return state;
    const nummer = await erstellen(paketTitel(issue));
    const aktuell = read();
    const found = aktuell.issues.find(match);
    if (nummer === null) {
      if (found) delete found.entscheidung;
      write(aktuell);
      throw new Error("GitHub hat das Issue abgelehnt");
    }
    if (found) found.entscheidung = nummer;
    return write(aktuell);
  }
  async function run() {
    const vorher = read();
    if (!vorher.enabled) return;
    const start = revision;
    try {
      const aktuell = await befunde(deps.lock(), vorher.quelle === "lokal" ? null : body => {
        if (start !== revision) throw new Error("abgeschaltet");
        return deps.fragen(body);
      });
      if (start !== revision) return;
      const checkedAt = new Date().toISOString();
      const alt = new Map(read().issues.map(issue => [issue.id, issue]));
      const issues = [...aktuell].map(([id, issue]) => alt.get(id) ?? { id, ...issue, seit: checkedAt });
      const neu = issues.filter(issue => !alt.has(issue.id));
      const state = { ...read(), checkedAt, failed: false, issues };
      delete state.erklaerung;
      write(state);
      if (neu.length) deps.melden({ kind: "netz.pakete", level: "warning", title: "Neue Paketbefunde (" + neu.length + ")", detail: "Befunde prüfen und einzeln über GitHub entscheiden" });
      if (vorher.modell && issues.length) {
        const erklaerung = await deps.erklaeren(vorher.modell, issues.map(paketTitel));
        if (revision === start) write({ ...read(), erklaerung });
      }
    } catch {
      if (revision !== start) return;
      write({ ...read(), failed: true });
      if (!vorher.failed) deps.melden({ kind: "netz.paketfehler", level: "warning", title: "Paketprüfung unvollständig", detail: "Lockfile, OSV und Modell prüfen." });
    }
  }
  return { read, save, run, modelle: deps.modelle, async tick(now: Date) {
    const state = read();
    if (!state.enabled) return;
    const datum = laufFaellig(now, state.stunde, state.datum);
    if (!datum || now.getHours() !== state.stunde) return;
    write({ ...state, datum });
    await run();
  }};
}
