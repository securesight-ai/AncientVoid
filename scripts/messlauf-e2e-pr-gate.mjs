#!/usr/bin/env node
/**
 * EPIC-P94 T94.8 — Messlauf zum informativen PR-Gate `e2e-pr` (ADR-0134).
 *
 *   node scripts/messlauf-e2e-pr-gate.mjs --since 2026-11-23 --until 2026-12-07 [--out <datei.md>]
 *
 * Liest die im Fenster gemergten PRs über `gh` (nur GET), behält die mit Treffer in
 * `apps/pwa/src/**`, `e2e/**` oder `packages/contracts/src/**` — dieselben Pfade wie der
 * Job `e2e-scope` in ci.yml — und berechnet je PR Öffnung → Merge, letzter Commit → Merge
 * und das Ergebnis des Checks `e2e-pr` neben `verify`. Median, p90 (Nearest-Rank) und n;
 * Ausgabe als Markdown-Tabelle auf stdout und optional in `--out`.
 *
 * Warum Schritt-Ergebnisse: `e2e-pr` fährt mit `continue-on-error`, damit er im PR nicht
 * blockiert. Der Check-Run meldet dann Erfolg, obwohl ein Schritt rot ist. Rot ist deshalb
 * nur über die Schritte des Jobs erkennbar (`actions/jobs/<id>`).
 * Exit 0 = ausgewertet, 2 = Aufruf- oder Abfragefehler.
 */
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

export const PFAD_FILTER = /^(apps\/pwa\/src\/|e2e\/|packages\/contracts\/src\/)/;
export const BEREICHE = ["apps/pwa/src/", "e2e/", "packages/contracts/src/"];
export const CHECK = "e2e-pr";
export const LISTEN_GRENZE = 100; // gh kürzt `files` und `commits` je Liste auf 100 Einträge
export const SEITE = 40; // PRs je Abfrage: files und commits bringen je bis 100 Unterknoten, bei 50×100×100 überschreitet GraphQL sein Limit
const MINUTE_MS = 60_000;

const TAG_MS = 86_400_000;
const ISO_TAG = /^\d{4}-\d{2}-\d{2}$/;

function aufruf() {
  const args = process.argv.slice(2);
  const opt = (name) => {
    const i = args.indexOf(name);
    return i >= 0 && args[i + 1] ? args[i + 1] : null;
  };
  const since = opt("--since");
  const until = opt("--until");
  const out = opt("--out");
  for (const t of [since, until]) {
    if (!t || !ISO_TAG.test(t) || Number.isNaN(Date.parse(t))) return null;
  }
  return { since, until, out };
}

function gh(args) {
  return JSON.parse(execFileSync("gh", args, { encoding: "utf8", maxBuffer: 256 * 1024 * 1024 }));
}

/**
 * Die PRs des Fensters [since, until] (until einschließlich). Pro Abfrage höchstens SEITE:
 * die Unterverbindungen files und commits (je bis 100) machen eine große Seite als
 * Knotenbudget bei GraphQL zu teuer. Eine volle Seite wird zeitlich halbiert.
 */
export function ladeZeitfenster({ since, until }, abfragen = gh) {
  const felder = "number,title,createdAt,mergedAt,files,commits,statusCheckRollup,headRefName";
  const prs = new Map();
  const iso = (ms) => new Date(ms).toISOString().replace(".000", "");
  const hole = (von, bis) => {
    const seite = abfragen(["pr", "list", "--state", "merged", "--limit", String(SEITE), "--search", `is:merged merged:${iso(von)}..${iso(bis)}`, "--json", felder]);
    if (seite.length >= SEITE) {
      if (bis - von <= MINUTE_MS) throw new Error(`mehr als ${SEITE} PRs in einer Minute ab ${iso(von)} — Fenster verkleinern`);
      const mitte = von + Math.floor((bis - von) / 2);
      hole(von, mitte);
      hole(mitte, bis);
      return;
    }
    for (const pr of seite) prs.set(pr.number, pr);
  };
  hole(Date.parse(since), Date.parse(until) + TAG_MS);
  return [...prs.values()];
}

export function ladePrs(opt) {
  const prs = ladeZeitfenster(opt);
  for (const pr of prs) {
    // Eine vollständige Liste ist verdächtig: bei 100 Einträgen steht der Rest nicht drin.
    if (pr.files.length >= LISTEN_GRENZE) pr.files = gh(["pr", "view", String(pr.number), "--json", "files"]).files;
    if (pr.commits.length >= LISTEN_GRENZE) pr.commits = gh(["pr", "view", String(pr.number), "--json", "commits"]).commits;
    const check = pr.statusCheckRollup.find((c) => (c.name ?? c.context) === CHECK);
    if (check?.detailsUrl) {
      const id = /\/job\/(\d+)/.exec(check.detailsUrl)?.[1];
      if (id) pr.e2ePrSchritte = gh(["api", `repos/{owner}/{repo}/actions/jobs/${id}`]);
    }
  }
  return prs;
}

export function trefferBereiche(pr) {
  return BEREICHE.filter((bereich) => pr.files.some((f) => PFAD_FILTER.test(f.path) && f.path.startsWith(bereich)));
}

/** Nearest-Rank-Quantil einer nicht leeren Zahlmenge (q in [0, 1]). */
export function quantil(werte, q) {
  if (werte.length === 0) return null;
  const s = [...werte].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.max(0, Math.ceil(q * s.length) - 1))];
}

export function median(werte) {
  if (werte.length === 0) return null;
  const s = [...werte].sort((a, b) => a - b);
  const mitte = Math.floor(s.length / 2);
  return s.length % 2 ? s[mitte] : (s[mitte - 1] + s[mitte]) / 2;
}

function statistik(werte) {
  const saubere = werte.filter((w) => Number.isFinite(w));
  const sortiert = [...saubere].sort((a, b) => a - b);
  const n = saubere.length;
  return {
    n,
    medianMin: n ? median(saubere) : null,
    p90Min: n ? quantil(saubere, 0.9) : null,
    minMin: n ? sortiert[0] : null,
    maxMin: n ? sortiert[n - 1] : null,
    langsamster: n ? werte.indexOf(sortiert[n - 1]) : null,
  };
}

/**
 * `rot`, `gruen`, `sonst` (abgebrochen, übersprungen, offen) oder `null` (kein Check).
 * Erfolg zählt nur, wenn kein Schritt des Jobs fehlgeschlagen ist.
 */
export function e2ePrErgebnis(pr) {
  const check = pr.statusCheckRollup?.find((c) => (c.name ?? c.context) === CHECK);
  if (!check) return null;
  const schluss = String(check.conclusion ?? check.state ?? "").toUpperCase();
  const job = pr.e2ePrSchritte;
  const schrittRot = (job?.steps ?? []).some((s) => s.conclusion === "failure") || job?.conclusion === "failure";
  const rot = ["FAILURE", "TIMED_OUT", "STARTUP_FAILURE", "ACTION_REQUIRED", "ERROR"].includes(schluss);
  if (rot || schrittRot) return "rot";
  if (schluss === "SUCCESS") return "gruen";
  return "sonst";
}

function pruefCheck(pr, name) {
  const check = pr.statusCheckRollup?.find((c) => (c.name ?? c.context) === name);
  return check ? String(check.conclusion ?? check.state ?? "").toUpperCase() : null;
}

export function auswerten(prs, { since, until }) {
  const von = Date.parse(since);
  const bis = Date.parse(until) + TAG_MS;
  const imFenster = prs.filter((pr) => pr.mergedAt && Date.parse(pr.mergedAt) >= von && Date.parse(pr.mergedAt) < bis);
  const pfad = imFenster.filter((pr) => trefferBereiche(pr).length > 0);
  const zeilen = pfad.map((pr) => {
    const merge = Date.parse(pr.mergedAt);
    const commits = (pr.commits ?? []).map((c) => Date.parse(c.committedDate)).filter(Number.isFinite);
    const letzter = commits.length ? Math.max(...commits) : NaN;
    return {
      nummer: pr.number,
      titel: pr.title,
      aMin: (merge - Date.parse(pr.createdAt)) / 60_000,
      bMin: Number.isFinite(letzter) ? (merge - letzter) / 60_000 : NaN,
      e2ePr: e2ePrErgebnis(pr),
      verify: pruefCheck(pr, "verify"),
    };
  });
  const checks = {
    mit: zeilen.filter((z) => z.e2ePr !== null).length,
    gruen: zeilen.filter((z) => z.e2ePr === "gruen").length,
    rot: zeilen.filter((z) => z.e2ePr === "rot").length,
    sonst: zeilen.filter((z) => z.e2ePr === "sonst").length,
    rotBeiVerifyGruen: zeilen.filter((z) => z.e2ePr === "rot" && z.verify === "SUCCESS").length,
  };
  return {
    fenster: { since, until },
    gemergt: imFenster.length,
    ausserhalb: prs.length - imFenster.length,
    pfad: {
      n: pfad.length,
      anteil: imFenster.length ? Math.round((pfad.length / imFenster.length) * 1000) / 10 : null,
      bereiche: Object.fromEntries(BEREICHE.map((b) => [b, pfad.filter((pr) => trefferBereiche(pr).includes(b)).length])),
    },
    oeffnungZuMerge: statistik(zeilen.map((z) => z.aMin)),
    letzterCommitZuMerge: statistik(zeilen.map((z) => z.bMin)),
    ohneCommit: zeilen.filter((z) => !Number.isFinite(z.bMin)).length,
    checks,
    zeilen: zeilen.map((z) => ({ ...z, aMin: Number.isFinite(z.aMin) ? Math.round(z.aMin) : null, bMin: Number.isFinite(z.bMin) ? Math.round(z.bMin) : null })),
  };
}

const fmtH = (min) => (min === null || min === undefined || !Number.isFinite(min) ? "n/a" : `${(min / 60).toFixed(1).replace(".", ",")} h`);

export function formatiere(erg, pruefstand) {
  const h = (min) => fmtH(min);
  const zeile = (label, t) => {
    const langsamster = t.langsamster !== null ? ` (PR #${erg.zeilen[t.langsamster].nummer})` : "";
    return `| ${label} | ${t.n} | ${h(t.medianMin)} | ${h(t.p90Min)} | ${h(t.minMin)} | ${h(t.maxMin)}${langsamster} |`;
  };
  const ber = erg.pfad.bereiche;
  const c = erg.checks;
  const d = pruefstand;
  const kopf = [
    `# E2E-PR-Gate: Merge-Durchlaufzeit der Pfad-PRs, ${erg.fenster.since} – ${erg.fenster.until}`,
    "",
    "## Prüfstand",
    "",
    `- Zeitraum: gemergt von ${erg.fenster.since} bis einschließlich ${erg.fenster.until} (UTC).`,
    `- Abfragezeitpunkt: ${d.zeitpunkt}.`,
    `- Werkzeug: ${d.gh}.`,
    `- Skript: \`scripts/messlauf-e2e-pr-gate.mjs\` @ \`${d.commit}\`.`,
    `- Kommando: \`${d.kommando}\`.`,
    `- Pfad-Filter: \`apps/pwa/src/**\`, \`e2e/**\`, \`packages/contracts/src/**\` — Dateipfade des PR.`,
    "",
    "## Rohzahlen",
    "",
    "| Kennzahl | Wert |",
    "|---|---|",
    `| Gemergte PRs im Fenster | ${erg.gemergt} |`,
    `| davon mit Pfad-Treffer | ${erg.pfad.n}${erg.pfad.anteil === null ? "" : ` (${String(erg.pfad.anteil).replace(".", ",")} %)`} — \`apps/pwa/src\` ${ber["apps/pwa/src/"]} · \`e2e\` ${ber["e2e/"]} · \`packages/contracts/src\` ${ber["packages/contracts/src/"]} |`,
  ];
  const tabellen = [
    "",
    "",
    "| Größe | n | Median | p90 | Minimum | Maximum |",
    "|---|---|---|---|---|---|",
    zeile("(a) Öffnung → Merge", erg.oeffnungZuMerge),
    zeile("(b) letzter Commit → Merge", erg.letzterCommitZuMerge),
    "",
    `PRs ohne auswertbaren Commit-Zeitstempel (in b nicht gezählt): ${erg.ohneCommit}.`,
    "",
    "## Check `e2e-pr` auf den Pfad-PRs",
    "",
    "| Kennzahl | Wert |",
    "|---|---|",
    `| Pfad-PRs mit Check \`e2e-pr\` | ${c.mit} |`,
    `| … davon grün | ${c.gruen} |`,
    `| … davon rot | ${c.rot} |`,
    `| … davon sonst (abgebrochen, übersprungen, offen) | ${c.sonst} |`,
    `| Pfad-PRs ohne Check \`e2e-pr\` | ${erg.pfad.n - c.mit} |`,
    `| \`e2e-pr\` rot bei \`verify\` grün | ${c.rotBeiVerifyGruen} |`,
    "",
    "## PRs im Einzelnen",
    "",
    "| PR | (a) Öffnung → Merge | (b) letzter Commit → Merge | `verify` | `e2e-pr` | Titel |",
    "|---|---|---|---|---|---|",
    ...erg.zeilen.map((z) => `| #${z.nummer} | ${h(z.aMin)} | ${h(z.bMin)} | ${z.verify ?? "n/a"} | ${z.e2ePr ?? "kein Check"} | ${String(z.titel).replace(/\|/g, "\\|")} |`),
    "",
  ];
  return `${kopf.join("\n")}${tabellen.join("\n")}`;
}

export function pruefstand(since, until, out) {
  const sh = (cmd, args) => execFileSync(cmd, args, { encoding: "utf8" }).split("\n")[0].trim();
  return {
    zeitpunkt: new Date().toISOString(),
    gh: sh("gh", ["--version"]),
    commit: (() => {
      try {
        return sh("git", ["rev-parse", "--short", "HEAD"]);
      } catch {
        return "unbekannt";
      }
    })(),
    kommando: `node scripts/messlauf-e2e-pr-gate.mjs --since ${since} --until ${until}${out ? ` --out ${out}` : ""}`,
  };
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const opt = aufruf();
  if (!opt) {
    process.stderr.write("usage: node scripts/messlauf-e2e-pr-gate.mjs --since YYYY-MM-DD --until YYYY-MM-DD [--out <datei.md>]\n");
    process.exit(2);
  }
  const erg = auswerten(ladePrs(opt), opt);
  const text = `${formatiere(erg, pruefstand(opt.since, opt.until, opt.out))}\n`;
  if (opt.out) writeFileSync(opt.out, text);
  process.stdout.write(text);
}
