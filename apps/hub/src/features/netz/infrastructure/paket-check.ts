import { readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { PaketCheck, type NotificationDraft } from "@ancientvoid/contracts";

const lockfile = z.object({ packages: z.record(z.string(), z.object({
  version: z.string().optional(), resolved: z.string().optional(), deprecated: z.string().optional(),
})) });
const antwort = z.object({ results: z.array(z.object({
  vulns: z.array(z.object({ id: z.string().regex(/^[\w.-]{1,120}$/) })).optional(),
  next_page_token: z.never().optional(),
}).strict()) });

async function befunde(lock: unknown, fragen: (body: string) => Promise<Response>) {
  const pakete = new Map<string, { name: string; version: string }>();
  const issues = new Map<string, { paket: string; hinweis: string }>();
  for (const p of Object.values(lockfile.parse(lock).packages)) {
    // Nur öffentliche Tarball-Namen, nie Workspace-Pfade, URLs oder private Registries.
    const name = /^https:\/\/registry\.npmjs\.org\/((?:@[\w.-]+\/)?[\w.-]+)\/-\//.exec(p.resolved ?? "")?.[1];
    if (!name || !p.version) continue;
    const paket = name + "@" + p.version;
    pakete.set(paket, { name, version: p.version });
    if (p.deprecated) issues.set(paket + ":deprecated", { paket, hinweis: "deprecated" });
  }
  if (!pakete.size) throw new Error("Keine öffentlichen npm-Pakete im Lockfile");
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
}) {
  const path = join(deps.dir, "paket-check.json");
  function read(): PaketCheck {
    try {
      return PaketCheck.parse(JSON.parse(readFileSync(path, "utf8")));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
      return { enabled: true, checkedAt: null, failed: false, issues: [] };
    }
  }
  function write(state: PaketCheck) {
    const tmp = path + "." + crypto.randomUUID();
    writeFileSync(tmp, JSON.stringify(state), { mode: 0o600, flag: "wx" });
    renameSync(tmp, path);
    return state;
  }
  return {
    read,
    save: (enabled: boolean) => write({ ...read(), enabled }),
    async run() {
      const vorher = read();
      if (!vorher.enabled) return;
      let aktuell;
      try {
        aktuell = await befunde(deps.lock(), body => {
          if (!read().enabled) throw new Error("abgeschaltet");
          return deps.fragen(body);
        });
      } catch {
        if (!read().enabled) return;
        write({ ...vorher, failed: true });
        if (!vorher.failed) deps.melden({ kind: "netz.pakete", level: "warning", title: "Paketprüfung unvollständig", detail: "Lockfile und OSV-Verbindung prüfen. Der letzte Stand bleibt erhalten." });
        return;
      }
      if (!read().enabled) return;
      const checkedAt = new Date().toISOString();
      const alt = new Map(vorher.issues.map(issue => [issue.id, issue]));
      const issues = [...aktuell].map(([id, issue]) => alt.get(id) ?? { id, ...issue, seit: checkedAt });
      write({ enabled: true, checkedAt, failed: false, issues });
      const neu = issues.filter(issue => !alt.has(issue.id));
      if (neu.length) deps.melden({ kind: "netz.pakete", level: "warning", title: "Neue Paketbefunde (" + neu.length + ")", detail: "Einstellungen → Sicherheit & Verbindung → Paketprüfung" });
    },
  };
}
