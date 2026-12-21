import type { LoopDarkBranch, LoopDarkGate, LoopDarkOutcome, LoopDarkPrevious, LoopDarkTrail, LoopDarkVerdict } from "@ancientvoid/contracts";
import type { DarkConfigSchema, DarkFabric, DarkFactoryConfig, DarkFactoryIo, DarkPlan } from "./ports.ts";
import { DarkLedger, type DarkRefusal, type DarkRefusalCode, type DarkRunRecord } from "./ledger.ts";
import { canonicalProject, readDarkSettings, type DarkSettings } from "./settings.ts";

/**
 * ADR-0129 §4: die Bremsen der Dark Factory. Der Loop-Connector fragt, hier
 * wird entschieden: Not-Aus, Tageslimits, ein offener Lauf je Ziel und je
 * Projekt, Diff-Grenze. Alles synchron — zwei Starts können sich nicht
 * dazwischenschieben.
 */
export interface DarkFactoryDeps {
  /** Ordner des Journals (`<dataDir>/dark`). */
  root: string;
  configPath: string;
  /** Port `fabric`: Ein-Knoten-Plan und Promotion-Regeln. */
  fabric: DarkFabric;
  /** Port Config: Schema des Abschnitts `darkFactory`. */
  configSchema: DarkConfigSchema;
  /** `dead`: die Session wird nie mehr arbeiten (gestoppt, Fehler, archiviert, gelöscht). */
  sessionState(sessionId: string): "alive" | "dead";
  /** ADR-0132: Branch eines Laufs als Trail verknüpfen; ohne Angabe wird übersprungen. */
  linkTrail?(publication: DarkPublication): Promise<LoopDarkTrail>;
  now?: () => number;
  log?: (line: string) => void;
  /** Datei-I/O; ohne Angabe: Feature-Tür-Defaults. */
  io: DarkFactoryIo;
}

export interface DarkPublication {
  project: string;
  target: string;
  branch: string;
  baseBranch: string;
  prUrl: string;
}

export type DarkPreflight = { ok: true } | { ok: false; code: DarkRefusalCode; reason: string };

export interface DarkStatus {
  enabled: boolean;
  /** Warum die Dark Factory gerade nichts tut, falls Config oder Journal unlesbar sind. */
  error: string | null;
  projects: string[];
  limits: { maxRunsPerDay: number; maxMergesPerDay: number; maxDiffLines: number } | null;
  today: { runs: number; merges: number };
  runs: DarkRunRecord[];
  refusals: DarkRefusal[];
}

const HISTORY = 50;
const clip = (s: string, max = 300) => (s.length > max ? `${s.slice(0, max - 1)}…` : s);

export class DarkFactory {
  private readonly deps: DarkFactoryDeps;
  private readonly io: DarkFactoryIo;
  private readonly ledger: DarkLedger;

  constructor(deps: DarkFactoryDeps) {
    this.deps = deps;
    this.io = deps.io;
    this.ledger = new DarkLedger(deps.root, this.io);
    if (this.ledger.broken) deps.log?.(`dark factory gesperrt: ${this.ledger.broken}`);
  }

  private contractSource: ((target: string) => string | null) | null = null;

  settings(): DarkSettings {
    return readDarkSettings(this.deps.configPath, this.deps.configSchema, this.io);
  }

  /** Steht das Projekt in der Allowlist `darkFactory.projects`? */
  allowsProject(project: string): boolean {
    const settings = this.settings();
    if (!settings.ok) return false;
    const wanted = canonicalProject(project, this.io);
    return settings.config.projects.some((p) => canonicalProject(p, this.io) === wanted);
  }

  /** Vor einem Automationsstart: würde die Zulassung abgelehnt? Eine Ablehnung steht in der Historie. */
  preflight(project: string, target: string): DarkPreflight {
    const blocker = this.blocker(canonicalProject(project, this.io), target);
    if (!blocker) return { ok: true };
    this.refuse(canonicalProject(project, this.io), target, blocker);
    return { ok: false, ...blocker };
  }

  /** Läuft im Projekt gerade ein Dark-Lauf? */
  busy(project: string): boolean {
    this.reconcile();
    const wanted = canonicalProject(project, this.io);
    return this.ledger.openRuns().some((r) => r.project === wanted);
  }

  /** Stand des Laufs einer Session; `null`: diese Session wurde nie zugelassen. */
  outcome(sessionId: string): LoopDarkOutcome | "open" | null {
    this.reconcile();
    const run = this.ledger.run(sessionId);
    return run ? (run.outcome ?? "open") : null;
  }

  refusalFor(sessionId: string): DarkRefusal | null {
    return this.ledger.refusals().findLast((r) => r.sessionId === sessionId) ?? null;
  }

  /** T96.14: Quelle der Fabric-Startverträge (später gebunden — Fabric entsteht vor der Dark Factory, kennt sie aber nicht). */
  setContractSource(source: ((target: string) => string | null) | null): void {
    this.contractSource = source;
  }

  gateFor(sessionId: string): LoopDarkGate {
    return {
      contract: (target) => this.contractSource?.(target) ?? null,
      admit: async (run) => this.admit(sessionId, canonicalProject(run.project, this.io), run.target),
      check: async () => this.verdict(sessionId),
      authorizeMerge: async (pr) => this.authorizeMerge(sessionId, pr),
      settle: (outcome) => this.settle(sessionId, outcome),
      record: (state) => this.record(sessionId, state),
      linkTrail: (publication) => this.linkTrail(sessionId, publication),
    };
  }

  status(): DarkStatus {
    if (!this.ledger.broken) this.reconcile();
    const settings = this.settings();
    const config = settings.ok ? settings.config : null;
    return {
      enabled: config?.enabled === true && !this.ledger.broken,
      error: this.ledger.broken ?? (settings.ok ? null : settings.reason),
      projects: config?.projects ?? [],
      limits: config ? { maxRunsPerDay: config.maxRunsPerDay, maxMergesPerDay: config.maxMergesPerDay, maxDiffLines: config.maxDiffLines } : null,
      today: { runs: this.runsToday(), merges: this.mergesToday() },
      runs: this.ledger.runs().slice(-HISTORY).reverse(),
      refusals: this.ledger.refusals().slice(-HISTORY).reverse(),
    };
  }

  // ── Entscheidungen ───────────────────────────────────────────────────────

  private admit(sessionId: string, project: string, target: string): LoopDarkVerdict {
    const known = this.ledger.run(sessionId);
    if (known) {
      if (known.project !== project || known.target !== target) return { ok: false, reason: "Session gehört zu einem anderen Dark-Lauf", mergeAuthorized: false };
      // ADR-0133: nur ein blockierter Lauf wird neu zugelassen, mit allen Bremsen.
      if (known.outcome?.result !== "blocked") return this.verdict(sessionId);
    }
    const previous = this.previous(project, target);
    const blocker = this.blocker(project, target);
    if (blocker) {
      this.refuse(project, target, blocker, sessionId);
      return { ok: false, reason: blocker.reason, mergeAuthorized: false };
    }
    this.ledger.append({ type: "admitted", at: this.iso(), sessionId, project, target });
    const verdict = this.verdict(sessionId);
    return verdict.ok && previous ? { ...verdict, previous } : verdict;
  }

  /** Der zuletzt beendete Lauf am Ziel, der einen Branch hatte. */
  private previous(project: string, target: string): LoopDarkPrevious | undefined {
    const last = this.ledger
      .runs()
      .filter((r) => r.project === project && r.target === target && r.branch && r.baseSha && r.outcome)
      .sort((a, b) => a.settledAt!.localeCompare(b.settledAt!))
      .at(-1);
    if (!last) return undefined;
    const outcome = last.outcome!;
    return {
      branch: last.branch!,
      baseSha: last.baseSha!,
      ...(last.criteria ? { criteria: last.criteria } : {}),
      ...(last.requirement ? { requirement: last.requirement } : {}),
      merged: outcome.result === "merged",
      ...(outcome.result === "blocked" ? { gate: outcome.gate, reason: outcome.reason } : {}),
    };
  }

  private record(sessionId: string, state: LoopDarkBranch): void {
    const run = this.ledger.run(sessionId);
    if (!run || run.settledAt || this.ledger.broken) return;
    const criteria = state.criteria?.slice(0, 200).map((c) => ({ id: clip(c.id, 60), text: clip(c.text) }));
    this.ledger.append({ type: "branch", at: this.iso(), sessionId, branch: clip(state.branch), baseSha: clip(state.baseSha, 64), ...(criteria ? { criteria } : {}), ...(state.requirement ? { requirement: clip(state.requirement, 2_000) } : {}) });
    // EPIC-P96 T96.2b: Dark-Pfad als Ein-Knoten-Plan abbilden — Validierung laut, ohne Gate-Wirkung.
    try {
      this.singleFactoryPlan(sessionId);
    } catch (err: unknown) {
      const detail = err instanceof Error ? err.message.split("\n")[0]! : String(err);
      this.deps.log?.(`dark ${sessionId}: Single-Factory-Plan ungültig — ${clip(detail)}`);
    }
  }

  /**
   * EPIC-P96 T96.2b / ADR-0143: bestehender Dark-Lauf als trivialer Ein-Knoten-Plan.
   * `null`, solange noch kein Branch/Base-SHA festgehalten ist. Ändert keine Bremsen.
   */
  singleFactoryPlan(sessionId: string): DarkPlan | null {
    this.reconcile();
    const run = this.ledger.run(sessionId);
    if (!run?.baseSha) return null;
    const settings = this.settings();
    const limits = settings.ok ? limitsOf(settings.config, this.deps.fabric) : undefined;
    const settingsOk = this.settings();
    const promotion = settingsOk.ok
      ? this.deps.fabric.migrateLegacyDarkMerge({
          ...(settingsOk.config.promotion !== undefined ? { promotion: settingsOk.config.promotion } : {}),
          ...(settingsOk.config.merge !== undefined ? { merge: settingsOk.config.merge } : {}),
        })
      : "auto";
    return this.deps.fabric.buildSingleFactoryPlan({
      project: run.project,
      target: run.target,
      baseSha: run.baseSha,
      ...(limits?.baseBranch ? { targetRef: limits.baseBranch } : {}),
      ...(run.requirement ? { requirement: run.requirement } : {}),
      ...(run.criteria ? { criteria: run.criteria } : {}),
      ...(limits ? { limits } : {}),
      promotion,
      provenanceProfile: "best-effort",
    });
  }

  private verdict(sessionId: string): LoopDarkVerdict {
    const run = this.ledger.run(sessionId);
    const mergeAuthorized = run?.mergeAuthorizedAt !== undefined;
    const no = (reason: string): LoopDarkVerdict => ({ ok: false, reason, mergeAuthorized });
    if (this.ledger.broken) return no(this.ledger.broken);
    if (!run) return no("Dieser Lauf ist nicht zugelassen");
    if (run.settledAt) return no("Dieser Lauf ist bereits beendet");
    const settings = this.settings();
    if (!settings.ok) return no(`Not-Aus: ${settings.reason}`);
    if (!settings.config.enabled) return no("Not-Aus: darkFactory.enabled ist false");
    return { ok: true, limits: limitsOf(settings.config, this.deps.fabric), mergeAuthorized };
  }

  /** EPIC-P105: je PR eine Freigabe — derselbe PR bleibt freigegeben (Wiederanlauf zählt nicht doppelt), jeder weitere zählt. */
  private authorizeMerge(sessionId: string, pr: { number: number; url: string } | undefined): LoopDarkVerdict {
    const verdict = this.verdict(sessionId);
    // Einmal freigegeben bleibt freigegeben (Wiederanlauf zählt nicht doppelt): vor P105 der Lauf, sonst der PR.
    if (!verdict.ok || (pr ? this.ledger.mergeAuthorizedFor(sessionId, pr.number) : verdict.mergeAuthorized)) return verdict;
    const settings = this.settings();
    const promotion = settings.ok
      ? this.deps.fabric.migrateLegacyDarkMerge({
          ...(settings.config.promotion !== undefined ? { promotion: settings.config.promotion } : {}),
          ...(settings.config.merge !== undefined ? { merge: settings.config.merge } : {}),
        })
      : "auto";
    // T96.9 / Q20: Shadow (und ask) erteilen nie Merge-Freigabe.
    if (!this.deps.fabric.shadowAllowsMerge(promotion)) {
      return {
        ok: false,
        reason:
          promotion === "shadowed"
            ? "Shadow-Promotion merged nie (AC-P96-9)"
            : "promotion:ask — automatische Merge-Freigabe verweigert",
        mergeAuthorized: false,
      };
    }
    const limit = settings.ok ? settings.config.maxMergesPerDay : 0;
    if (this.mergesToday() >= limit) return { ok: false, reason: `Tageslimit Merges erreicht (${limit} je UTC-Tag)`, mergeAuthorized: false };
    this.ledger.append({ type: "merge_authorized", at: this.iso(), sessionId, ...(pr ? { pr: pr.number } : {}) });
    return { ...verdict, mergeAuthorized: true };
  }

  private settle(sessionId: string, outcome: LoopDarkOutcome): void {
    const run = this.ledger.run(sessionId);
    if (!run || run.settledAt || this.ledger.broken) {
      this.deps.log?.(`dark ${sessionId}: Ergebnis ${outcome.result} nicht gebucht (${this.ledger.broken ?? (run ? "schon beendet" : "unbekannter Lauf")})`);
      return;
    }
    const compact: LoopDarkOutcome =
      outcome.result === "merged"
        ? { result: "merged", prUrl: clip(outcome.prUrl) }
        : outcome.result === "shadowed"
          ? {
              result: "shadowed",
              ...(outcome.prUrl ? { prUrl: clip(outcome.prUrl) } : {}),
              ...(outcome.reason ? { reason: clip(outcome.reason) } : {}),
            }
          : {
              result: "blocked",
              gate: outcome.gate,
              reason: clip(outcome.reason),
              ...(outcome.prUrl ? { prUrl: clip(outcome.prUrl) } : {}),
            };
    this.ledger.append({ type: "settled", at: this.iso(), sessionId, outcome: compact });
  }

  /** Nur für den eigenen, zugelassenen Lauf und nie bei gezogenem Not-Aus. */
  private async linkTrail(sessionId: string, publication: { branch: string; prUrl: string }): Promise<LoopDarkTrail> {
    const verdict = this.verdict(sessionId);
    if (!verdict.ok) return { linked: false, detail: clip(verdict.reason) };
    const { project, target } = this.ledger.run(sessionId)!;
    // Eigener Branch: `…/<Ziel>` oder `…/<Ziel>-<n>` nach „neu beginnen“.
    const tail = publication.branch.slice(publication.branch.lastIndexOf("/") + 1);
    if (!publication.branch.includes("/") || (tail !== target && !(tail.startsWith(`${target}-`) && /^\d{1,3}$/.test(tail.slice(target.length + 1))))) return { linked: false, detail: "Branch gehört nicht zum Ziel dieses Laufs" };
    const result: LoopDarkTrail = this.deps.linkTrail
      ? await this.deps
          .linkTrail({ project, target, branch: publication.branch, baseBranch: verdict.limits.baseBranch, prUrl: clip(publication.prUrl) })
          .catch((err: unknown) => ({ linked: false, detail: err instanceof Error ? err.message.split("\n")[0]! : String(err) }))
      : { linked: false, detail: "Entire ist an diesem Hub nicht eingerichtet" };
    const compact = { linked: result.linked, detail: clip(result.detail) };
    if (!compact.linked) this.deps.log?.(`dark ${target}: Trail übersprungen — ${compact.detail}`);
    if (!this.ledger.broken) this.ledger.append({ type: "trail", at: this.iso(), sessionId, ...compact });
    return compact;
  }

  private blocker(project: string, target: string): { code: DarkRefusalCode; reason: string } | null {
    if (this.ledger.broken) return { code: "state", reason: this.ledger.broken };
    const settings = this.settings();
    if (!settings.ok) return { code: "off", reason: `Not-Aus: ${settings.reason}` };
    if (!settings.config.enabled) return { code: "off", reason: "Not-Aus: darkFactory.enabled ist false" };
    this.reconcile();
    const open = this.ledger.openRuns().find((r) => r.target === target || r.project === project);
    if (open) return { code: "duplicate", reason: `Es läuft schon ein Dark-Lauf (${open.target}, Session ${open.sessionId.slice(0, 8)})` };
    const limit = settings.config.maxRunsPerDay;
    if (this.runsToday() >= limit) return { code: "limit", reason: `Tageslimit Läufe erreicht (${limit} je UTC-Tag)` };
    return null;
  }

  private refuse(project: string, target: string, blocker: { code: DarkRefusalCode; reason: string }, sessionId?: string): void {
    this.deps.log?.(`dark abgelehnt ${target}: ${blocker.reason}`);
    if (this.ledger.broken) return;
    this.ledger.append({ type: "refused", at: this.iso(), ...(sessionId ? { sessionId } : {}), project, target, code: blocker.code, reason: clip(blocker.reason) });
  }

  /** Eine tote Session bucht nichts mehr — ihr Lauf darf Ziel und Projekt nicht ewig sperren. */
  private reconcile(): void {
    if (this.ledger.broken) return;
    for (const run of this.ledger.openRuns()) {
      if (this.deps.sessionState(run.sessionId) !== "dead") continue;
      this.ledger.append({ type: "settled", at: this.iso(), sessionId: run.sessionId, outcome: { result: "blocked", gate: "verify", reason: "Session beendet, ohne ein Ergebnis zu melden" } });
    }
  }

  private iso(): string {
    return new Date(this.deps.now?.() ?? Date.now()).toISOString();
  }

  private runsToday(): number {
    const day = this.iso().slice(0, 10);
    return this.ledger.admissions().filter((at) => at.startsWith(day)).length;
  }

  private mergesToday(): number {
    const day = this.iso().slice(0, 10);
    return this.ledger.mergeAuthorizationsOf().filter((at) => at.startsWith(day)).length;
  }
}

const limitsOf = (config: DarkFactoryConfig, fabric: DarkFabric) => ({
  baseBranch: config.baseBranch,
  requiredChecks: config.requiredChecks,
  maxDiffLines: config.maxDiffLines,
  ciTimeoutMs: config.ciTimeoutMinutes * 60_000,
  reviewTimeoutMs: config.reviewTimeoutMinutes * 60_000,
  maxRepairs: config.maxRepairAttempts,
  promotion: fabric.migrateLegacyDarkMerge({
    ...(config.promotion !== undefined ? { promotion: config.promotion } : {}),
    ...(config.merge !== undefined ? { merge: config.merge } : {}),
  }),
});
