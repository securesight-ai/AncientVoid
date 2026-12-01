import { randomUUID } from "node:crypto";
import { z } from "zod";
import type {
  PentestJobDetail,
  PentestScanJob,
  PentestStatus,
  ScanBackendResponse,
} from "@ancientvoid/contracts";
import {
  PentestScanRequest,
  ScanBackendResponse as ScanBackendResponseSchema,
  SCAN_EVENT_MAX_BYTES,
  SCAN_OUTPUT_MAX_CHARS,
  SCAN_RISKY_TOOLS,
  type PentestBackendStatus,
  type PentestJobSummary,
  type PentestSettingsBackend,
  type ScanBackendDecl,
  type ScanProfile,
  type ScanTargetEntry,
  type ScanTool,
  type ScanToolDecl,
} from "@ancientvoid/contracts";
import type { ApprovalService, OperationStore } from "../approvals/index.ts";
import { createScanHttpBackend, ScanBackendError, type ScanBackend, type ScanBackendDeps } from "./backend.ts";
import { createScanArtexBackend } from "./backend-artex.ts";
import { createScanJournal, type JournalDeps, type ScanJournal } from "./journal.ts";

/**
 * EPIC-P80 (ADR-0118): der Scan-Dienst. Auftraggeber und Anzeiger, nie
 * Ausführungswerk — der Adapter bringt die Ergebnisse, der Hub schreibt sie
 * ins Journal (K7) und lagert Volltexte als Blob (K5). Der Analysekopf bleibt
 * der unsrige: geparst wird deterministisch, Backend-Text ist Daten, nie
 * Anweisung (PRD §8.5, D3).
 *
 * EPIC-P93 (ADR-0118 Nachtrag): der Dienst bedient mehrere Backends — das Deck
 * (P80) und ARTEX, jedes für seinen Zweck. Ein Lauf geht an das Backend, das
 * das Profil bedient; die Bestände bleiben getrennt, der Journal-Eintrag nennt
 * das Backend. Ohne Konfiguration fehlt kein Backend still: `backends` bleibt
 * leer und der Status sagt es (K10).
 */

export interface ScanServiceConfig {
  /** Backend-URL (Übergang: HTTP-API des Decks); `null` = nicht angebunden. */
  backendUrl: string | null;
  /** ADR-0011: Secrets nur als Dateireferenz. */
  credentialsFile: string | null;
  enabled: boolean;
  /** Prüfzyklus — muss unter 60 s bleiben (K9). */
  probeIntervalMs: number;
  /** Hub-Job-Timeout > Backend-Timeout (300 s), sonst hängt der Job sichtbar statt still (K9). */
  timeoutMs: number;
  windowHours: number;
  /** Ziel-Allowliste (D5): die Sicherheitsgrenze, nicht die UI. */
  targets: ScanTargetEntry[];
  /** Deklarierte Tools (D4): riskante laufen nur über den Approval-Weg. */
  tools: ScanToolDecl[];
  /**
   * EPIC-P93: die Backends dieser Installation (die Weiche). Sind keine
   * deklariert, gilt `backendUrl` allein als Deck-Backend (P80, unverändert).
   */
  backends?: ScanBackendDecl[];
}

/** EPIC-P93: die Einstellungen, die der Dienst braucht (SettingsStore-Form). */
interface ScanSettings {
  get(key: string): string | null;
  set(key: string, value: string | null): void;
}

export interface ScanServiceDeps extends JournalDeps {
  fetch?(url: string, init?: RequestInit): Promise<Response>;
  approvals?: ApprovalService;
  operations?: OperationStore;
  /** EPIC-P93: der SettingsStore des Hubs (Schlüssel `pentest.backend.<id>.llmProfile`). */
  settings?: ScanSettings;
  logger?: { info(m: string): void; warn(m: string): void; error(m: string): void };
}

type ScanToolName = ScanTool;

/** Pseudo-Session für Freigaben ohne Session-Kontext (Muster knowledge). */
const SCAN_SESSION = "pentest";

/** EPIC-P93: ein Backend der Weiche — Deklaration, Adapter, Probe-Zustand. */
interface ScanBackendEntry {
  decl: ScanBackendDecl;
  backend: ScanBackend;
  state: PentestBackendStatus["state"];
  detail: string | null;
  checkedAt: string | null;
  /** ÄNDERBAR ist nur ARTEX (AC-P93-7): das Deck nimmt kein Profil pro Aufruf an. */
  editable: boolean;
}

/** Persistierter Freigaben-Payload (ADR-0019): beim Ausführen neu geprüft, nie geglaubt. */
const ScanRunPayload = z.object({ request: PentestScanRequest, actor: z.string().nullable() });

export type ScanCall<T> = ({ ok: true } & T) | { ok: false; error: string };

export class ScanService {
  private readonly config: ScanServiceConfig;
  private readonly deps: ScanServiceDeps;
  private readonly journal: ScanJournal;
  private readonly backends: ScanBackendEntry[];
  private statusCache: PentestStatus;
  private timer: ReturnType<typeof setInterval> | null = null;

  constructor(config: ScanServiceConfig, deps: ScanServiceDeps, dir: string) {
    this.config = config;
    this.deps = deps;
    this.journal = createScanJournal(deps, dir, { windowHours: config.windowHours });
    this.backends = this.buildBackends(deps);
    this.statusCache = this.summaryStatus();
  }

  /** Die Weiche: deklarierte Backends, sonst das Einzel-Backend aus `backendUrl` (P80). */
  private buildBackends(deps: ScanServiceDeps): ScanBackendEntry[] {
    const deklariert = this.config.backends ?? [];
    const Liste = deklariert.length > 0
      ? deklariert
      : this.config.backendUrl && this.config.enabled
        ? [deckFallbackDecl(this.config)]
        : [];
    const adapterDeps: ScanBackendDeps = { readFile: deps.readFile, ...(deps.fetch ? { fetch: deps.fetch } : {}) };
    return Liste.map((decl): ScanBackendEntry => ({
      decl,
      backend:
        decl.kind === "artex"
          ? createScanArtexBackend(
              {
                url: decl.url,
                pollIntervalMs: decl.pollIntervalMs ?? this.config.probeIntervalMs,
                timeoutMs: decl.jobTimeoutMs ?? this.config.timeoutMs,
                ...(decl.credentialsFile ? { credentialsFile: decl.credentialsFile } : {}),
              },
              adapterDeps,
            )
          : createScanHttpBackend(
              { url: decl.url, timeoutMs: decl.jobTimeoutMs ?? this.config.timeoutMs, ...(decl.credentialsFile ? { credentialsFile: decl.credentialsFile } : {}) },
              adapterDeps,
            ),
      state: "unknown",
      detail: "noch nicht geprüft",
      checkedAt: null,
      editable: decl.kind === "artex",
    }));
  }

  /** Der wirksame Profilwert: die Einstellung schlägt den Konfigurations-Default (AC-P93-7). */
  private llmProfileFor(decl: ScanBackendDecl): string | null {
    const gespeichert = this.deps.settings?.get(`pentest.backend.${decl.id}.llmProfile`);
    return gespeichert ?? decl.llmProfile ?? null;
  }

  /** GET/PUT /api/settings/pentest/backends/:id (AC-P93-7). */
  settingsView(): PentestSettingsBackend[] {
    return this.backends.map((b) => ({
      id: b.decl.id,
      label: b.decl.label,
      kind: b.decl.kind,
      llmProfile: this.deps.settings?.get(`pentest.backend.${b.decl.id}.llmProfile`) ?? null,
      defaultLlmProfile: b.decl.llmProfile ?? null,
      editable: b.editable,
    }));
  }

  setLlmProfile(backendId: string, value: string | null): { ok: true } | { ok: false; error: string } {
    const entry = this.backends.find((b) => b.decl.id === backendId);
    if (!entry) return { ok: false, error: `Kein Backend „${backendId}" — die Liste oben nennt die.` };
    if (!entry.editable) return { ok: false, error: `${entry.decl.label} nimmt kein Profil pro Auftrag an — das steht in der Konfiguration.` };
    if (!this.deps.settings) return { ok: false, error: "Kein Einstellungsspeicher — hier ist nichts zu setzen." };
    this.deps.settings.set(`pentest.backend.${backendId}.llmProfile`, value);
    return { ok: true };
  }

  /** K7: Journal neu aufbauen; Läufe aus einem früheren Prozess sterben sichtbar —
   * außer das Backend kennt den Lauf noch und kann ihn zu Ende lesen (BUG-0324, ADR-0118). */
  async load(): Promise<void> {
    await this.journal.load();
    for (const job of this.journal.jobs()) {
      if (job.state !== "queued" && job.state !== "running") continue;
      const entry = job.sourceRef ? this.backends.find((b) => b.decl.id === job.backend || b.decl.label === job.backend) : undefined;
      if (entry?.backend.resume && this.leine(job, entry) > 0) {
        this.wiederan(entry, job);
        continue;
      }
      await this.journal.append({ ...job, state: "failed", finishedAt: this.now(), error: "Hub neu gestartet — der Lauf endete nicht (K7-Aufarbeitung)", approvalId: job.approvalId });
    }
  }

  start(): void {
    void this.probe();
    this.timer = setInterval(() => void this.probe(), this.config.probeIntervalMs);
    this.timer.unref?.();
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  status(): PentestStatus {
    return this.statusCache;
  }

  targets(): ScanTargetEntry[] {
    if (this.backends.length === 0) return this.config.targets;
    const alle = new Map<string, ScanTargetEntry>();
    for (const entry of this.backends) for (const t of entry.decl.targets) if (!alle.has(t.target)) alle.set(t.target, t);
    return [...alle.values()];
  }

  /** Die Ziel- und Profilliste je Backend für PWA und hubctl (EPIC-P93). */
  backendsView(): { id: string; label: string; kind: "deck-http" | "artex"; targets: ScanTargetEntry[]; profiles: ScanProfile[] }[] {
    return this.backends.map((b) => ({ id: b.decl.id, label: b.decl.label, kind: b.decl.kind, targets: b.decl.targets, profiles: b.decl.profiles }));
  }

  tools(): ScanToolDecl[] {
    return this.config.tools;
  }

  async probe(): Promise<PentestStatus> {
    for (const entry of this.backends) {
      try {
        await entry.backend.probe();
        entry.state = "ok";
        entry.detail = null;
      } catch (err) {
        entry.state = err instanceof ScanBackendError ? err.state : "unreachable";
        entry.detail = err instanceof Error ? err.message : String(err);
      }
      entry.checkedAt = this.now();
    }
    this.statusCache = this.summaryStatus();
    return this.statusCache;
  }

  /** Die Kopfzeile: der Zustand des BACKENDS, das tatsächlich bedient (P93). */
  private summaryStatus(): PentestStatus {
    if (this.backends.length === 0) {
      return {
        configured: false,
        state: "config",
        detail: this.config.enabled
          ? "Kein Backend angebunden — pentest.backends bzw. pentest.backendUrl fehlt (credentialsFile als Dateireferenz, ADR-0011)."
          : "pentest.enabled ist aus.",
        checkedAt: null,
        probeIntervalMs: this.config.probeIntervalMs,
        backends: [],
      };
    }
    const defaultBackend = this.backends[0]!;
    return {
      configured: true,
      state: defaultBackend.state,
      detail: defaultBackend.detail,
      checkedAt: defaultBackend.checkedAt,
      probeIntervalMs: this.config.probeIntervalMs,
      backends: this.backends.map((b) => ({
        id: b.decl.id,
        label: b.decl.label,
        kind: b.decl.kind,
        configured: true,
        state: b.state,
        detail: b.detail,
        checkedAt: b.checkedAt,
        profiles: b.decl.profiles,
        llmProfile: this.llmProfileFor(b.decl),
        editable: b.editable,
      })),
    };
  }

  jobs(): PentestScanJob[] {
    return this.journal.jobs();
  }

  async detail(id: string): Promise<PentestJobDetail | null> {
    const job = this.journal.get(id);
    if (!job) return null;
    if (!job.blob) return { job, parsed: null, output: null, truncated: false };
    const raw = await this.journal.blobGet(job.blob.hash);
    if (!raw) return { job, parsed: null, output: null, truncated: job.summary?.truncated ?? false };
    let stored: unknown;
    try {
      stored = JSON.parse(raw);
    } catch {
      return { job, parsed: null, output: null, truncated: true };
    }
    const parsed = ScanBackendResponseSchema.safeParse(stored);
    if (!parsed.success) return { job, parsed: null, output: null, truncated: true };
    return {
      job,
      parsed: parsed.data,
      output: typeof parsed.data.output === "string" ? parsed.data.output.slice(0, SCAN_OUTPUT_MAX_CHARS) : null,
      truncated: job.summary?.truncated ?? false,
    };
  }

  /** Direkter Lauf (Policy `allow`). Riskante Tools bleiben am Approval-Weg (D4). */
  async scanNow(raw: unknown, actor: string | null): Promise<ScanCall<{ job: PentestScanJob }>> {
    const request = PentestScanRequest.safeParse(raw);
    if (!request.success) return { ok: false, error: `${request.error.issues[0]?.path.join(".") || "target"}: ${request.error.issues[0]?.message ?? "ungültig"}` };
    const begun = await this.begin(request.data, null, actor);
    if (!begun.ok) return begun;
    return this.execute(begun.entry, begun.job, request.data);
  }

  /** BUG-0323: Start und Antwort — der Lauf läuft im Hintergrund, das Ergebnis kommt über detail(). */
  async startScan(raw: unknown, actor: string | null): Promise<ScanCall<{ job: PentestScanJob }>> {
    const request = PentestScanRequest.safeParse(raw);
    if (!request.success) return { ok: false, error: `${request.error.issues[0]?.path.join(".") || "target"}: ${request.error.issues[0]?.message ?? "ungültig"}` };
    const begun = await this.begin(request.data, null, actor);
    if (!begun.ok) return begun;
    this.feuer(begun.entry, begun.job, request.data);
    return { ok: true, job: begun.job };
  }

  /** Freigabe-Weg (Policy `approve`): einwerfen, entscheiden lassen, ausführen. */
  requestScan(raw: unknown, actor: string | null): { approvalId: string; summary: string } | { error: string } | null {
    const request = PentestScanRequest.safeParse(raw);
    if (!request.success) return { error: `${request.error.issues[0]?.path.join(".") || "target"}: ${request.error.issues[0]?.message ?? "ungültig"}` };
    if (!this.backends.length) return { error: this.statusCache.detail ?? "Kein Backend angebunden." };
    const entry = this.pick(request.data);
    if (!entry) return { error: `Kein Backend bedient Profil ${request.data.profile} auf „${request.data.target}" — die Liste oben nennt die.` };
    const refused = this.refuseOffList(request.data.target, entry);
    if (refused) return { error: refused };
    if (!this.deps.approvals || !this.deps.operations) return { error: "Keine Freigabe-Warteschlange konfiguriert — hier ist nichts zu fragen." };
    const summary = `${actor ?? "Jemand"} möchte einen ${request.data.profile}-Scan auf „${request.data.target}" (${request.data.tool}).`;
    const req = this.deps.approvals.create(SCAN_SESSION, "write", "scan.run", summary);
    this.deps.operations.create(req.id, SCAN_SESSION, "scan.run", { request: request.data, actor }, 0, actor);
    return { approvalId: req.id, summary };
  }

  /** Führt eine freigegebene Anfrage genau einmal aus (ADR-0019), aufgerufen aus der Decide-Route. */
  async applyApprovedScan(approvalId: string): Promise<{ ok: boolean; detail?: string }> {
    const ops = this.deps.operations;
    if (!ops) return { ok: false, detail: "no operation store" };
    const op = ops.get(approvalId);
    if (!op || op.kind !== "scan.run") return { ok: false, detail: "no pending scan for this approval" };
    const payload = ScanRunPayload.safeParse(op.payload);
    if (!payload.success) return { ok: false, detail: "Payload der Freigabe hat die erwartete Form nicht mehr." };
    if (!ops.transition(op.id, ["pending"], "dispatching")) return { ok: false, detail: `operation already ${ops.get(op.id)?.state ?? "gone"}` };
    const begun = await this.begin(payload.data.request, approvalId, payload.data.actor);
    if (!begun.ok) {
      ops.transition(op.id, ["dispatching"], "failed", begun.error);
      return { ok: false, detail: begun.error };
    }
    this.feuer(begun.entry, begun.job, payload.data.request);
    ops.transition(op.id, ["dispatching"], "done", `job ${begun.job.id}`);
    return { ok: true, detail: begun.job.id };
  }

  // ——— intern ———

  private isRisky(tool: ScanToolName): boolean {
    const decl = this.config.tools.find((t) => t.tool === tool);
    return decl ? decl.risky || (SCAN_RISKY_TOOLS as readonly string[]).includes(tool) : (SCAN_RISKY_TOOLS as readonly string[]).includes(tool);
  }

  /** D5: gescannt wird nur, was auf der Allowliste steht — sonst sichtbarer Abbruch.
   * Je Backend (P93): was das eine darf, darf das andere noch lange nicht. */
  private refuseOffList(target: string, entry: ScanBackendEntry | null): string | null {
    const Liste = entry ? entry.decl.targets : this.config.targets;
    if (Liste.length === 0 || Liste.some((t) => t.target === target)) return null;
    return `Ziel „${target}" steht nicht auf der Allowliste${entry ? ` von ${entry.decl.label}` : ""} (D5) — scannen tue ich nur, was dort steht.`;
  }

  /** Die Weiche (P93): ausdrückliche Wahl, sonst das Backend, das Profil und Ziel bedient. */
  private pick(request: PentestScanRequest): ScanBackendEntry | null {
    const like = this.backends.filter((b) => b.decl.enabled !== false);
    if (request.backend) return like.find((b) => b.decl.id === request.backend) ?? null;
    return like.find((b) => b.decl.profiles.includes(request.profile) && b.decl.targets.some((t) => t.target === request.target))
      ?? like.find((b) => b.decl.profiles.includes(request.profile))
      ?? null;
  }

  /** Prüft die Vorgaben, nimmt den Job an und schreibt ihn als laufend ins Journal. */
  private async begin(request: PentestScanRequest, approvalId: string | null, _actor: string | null): Promise<ScanCall<{ entry: ScanBackendEntry; job: PentestScanJob }>> {
    const entry = this.pick(request);
    if (!entry) {
      if (request.backend) return { ok: false, error: `Kein Backend „${request.backend}" — die Liste oben nennt die.` };
      return { ok: false, error: this.statusCache.detail ?? "Kein Backend angebunden." };
    }
    const refused = this.refuseOffList(request.target, entry);
    if (refused) return { ok: false, error: refused };
    if (this.isRisky(request.tool) && !approvalId) return { ok: false, error: `Tool ${request.tool} ist als riskant deklariert — es läuft nur über die Freigabe (D4).` };

    const job: PentestScanJob = {
      id: randomUUID(),
      target: request.target,
      profile: request.profile,
      tool: request.tool,
      backend: entry.decl.label,
      state: "queued",
      sourceRef: null,
      approvalId,
      createdAt: this.now(),
      startedAt: null,
      finishedAt: null,
      error: null,
      summary: null,
      blob: null,
    };
    await this.journal.append(job);
    job.state = "running";
    job.startedAt = this.now();
    await this.journal.append(job);
    return { ok: true, entry, job };
  }

  /** Führt den angenommenen Job zu Ende — Ergebnis ins Journal, Detail Sichtbar über detail(). */
  private async execute(entry: ScanBackendEntry, job: PentestScanJob, request: PentestScanRequest): Promise<ScanCall<{ job: PentestScanJob }>> {
    let response;
    try {
      response = await entry.backend.scan(request.target, request.profile, AbortSignal.timeout(this.leine(job, entry)), {
        llmProfile: this.llmProfileFor(entry.decl),
        goal: request.goal ?? null,
        // BUG-0324: die Backend-Kennung ins Journal, sobald sie existiert — nur so findet
        // ein neu startender Dienst den Lauf wieder (K7, Regel 4).
        onSourceRef: async (ref: string) => {
          job.sourceRef = ref;
          await this.journal.append(job);
        },
      });
    } catch (err) {
      return this.fail(job, err);
    }
    return this.finish(job, response);
  }

  /** BUG-0324: einen Lauf, den das Backend noch kennt, nach einem Neustart zu Ende lesen. */
  private wiederan(entry: ScanBackendEntry, job: PentestScanJob): void {
    void (async () => {
      let response;
      try {
        response = await entry.backend.resume!(job.sourceRef!, AbortSignal.timeout(this.leine(job, entry)));
      } catch (err) {
        return this.fail(job, err);
      }
      return this.finish(job, response);
    })().catch((err: unknown) => {
      this.deps.logger?.error(`Wiederangesetzter Lauf ${job.id} fehlgeschlagen: ${err instanceof Error ? err.message : String(err)}`);
    });
  }

  /** Restliche Zeitgrenze des Hubs für diesen Lauf (K9). */
  private leine(job: PentestScanJob, entry: ScanBackendEntry): number {
    return (entry.decl.jobTimeoutMs ?? this.config.timeoutMs) - (Date.now() - Date.parse(job.startedAt ?? job.createdAt));
  }

  private async fail(job: PentestScanJob, err: unknown): Promise<ScanCall<{ job: PentestScanJob }>> {
    job.state = isTimeout(err) ? "timeout" : "failed";
    job.error = err instanceof Error ? err.message : String(err);
    job.finishedAt = this.now();
    await this.journal.append(job);
    return { ok: false, error: job.error };
  }

  private async finish(job: PentestScanJob, response: ScanBackendResponse): Promise<ScanCall<{ job: PentestScanJob }>> {

    const summary: PentestJobSummary = {
      hosts: response.parsed.hosts.length,
      hostsUp: response.parsed.hosts.filter((h) => h.status !== null && /up/i.test(h.status)).length,
      portsOpen: response.parsed.hosts.reduce((n, h) => n + h.ports.filter((p) => p.endsWith(":open")).length, 0),
      findings: response.parsed.findings.length,
      truncated: (response.output?.length ?? 0) >= SCAN_OUTPUT_MAX_CHARS,
    };
    // K5: Volltext als Blob (die ganze Backend-Antwort), die Journal-Zeile bleibt unter der Grenze.
    const blob = await this.journal.blobPut(JSON.stringify(response));
    if (Buffer.byteLength(JSON.stringify({ ...job, summary, blob }), "utf8") > SCAN_EVENT_MAX_BYTES) {
      this.deps.logger?.warn("Journal-Zeile trotz Blob über der K5-Grenze — Felder kappen");
    }
    job.state = "done";
    job.finishedAt = this.now();
    job.summary = summary;
    job.blob = blob;
    await this.journal.append(job);
    return { ok: true, job };
  }

  /** Läuft im Hintergrund — der Start soll antworten, während das Backend noch arbeitet (BUG-0323). */
  private feuer(entry: ScanBackendEntry, job: PentestScanJob, request: PentestScanRequest): void {
    this.execute(entry, job, request).catch((err) => {
      this.deps.logger?.error(`Scan-Lauf ${job.id} im Hintergrund fehlgeschlagen: ${err instanceof Error ? err.message : String(err)}`);
    });
  }

  private now(): string {
    return new Date().toISOString();
  }
}

/** EPIC-P93: die alte Einzel-Backend-Konfiguration als Deck-Deklaration — unverändertes Verhalten. */
function deckFallbackDecl(config: ScanServiceConfig): ScanBackendDecl {
  return {
    id: "default",
    kind: "deck-http",
    label: "SiLenT-Deck",
    url: config.backendUrl ?? "",
    profiles: ["quick", "services", "full"],
    targets: config.targets,
    enabled: true,
    ...(config.credentialsFile ? { credentialsFile: config.credentialsFile } : {}),
  };
}

function isTimeout(err: unknown): boolean {
  return (err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError")) || (err instanceof ScanBackendError && err.state === "unreachable" && /timeout|abort/i.test(err.message));
}
