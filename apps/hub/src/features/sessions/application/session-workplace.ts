/**
 * EPIC-P112 T112.49 — Gruppe W (Arbeitsplatz), ohne extends.
 */
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { win32 } from "node:path";

const execFileAsync = promisify(execFile);
import type {
  Ack,
  HubLogger,
  PendingOperation,
  SessionRecord,
  SessionSpec,
  SessionStatus,
  WorkspaceManifest,
  WorkspaceServiceStatus,
  WorkspaceSetupApproval,
  WorkspaceStatus,
} from "@ancientvoid/contracts";
import { isLoopAdapter } from "@ancientvoid/contracts";
import type { LiveSession } from "../domain/session-state.ts";
import type { EventLog, SessionCollaborators } from "./ports.ts";
import type {
  ApprovalGate,
  CheckoutLeases,
  ManifestZustimmungen,
  OperationsJournal,
  Workplace,
  WorkspaceDienste,
  WorkspaceLaufzeit,
} from "./workspace-ports.ts";

export interface SessionWorkplaceDeps {
  live: Map<string, LiveSession>;
  store: EventLog;
  worktrees: Workplace | undefined;
  workspaces: WorkspaceLaufzeit;
  workspaceServices: WorkspaceDienste;
  manifestApprovals: ManifestZustimmungen;
  checkoutLeases: CheckoutLeases;
  approvals: ApprovalGate | undefined;
  workspaceApprovals: ApprovalGate | undefined;
  collaborators: SessionCollaborators;
  operationStore: OperationsJournal;
  logger: HubLogger;
  pathExists: (path: string) => boolean;
  get: (sessionId: string) => SessionRecord | undefined;
  emitSystem: (session: LiveSession, kind: string, payload: Record<string, unknown>) => Promise<void>;
  setStatus: (session: LiveSession, status: SessionStatus) => Promise<void>;
  workdirOf: (sessionId: string) => string | undefined;
  openStopped: (sessionId: string) => LiveSession | undefined;
  launchAdapter: (session: LiveSession, startSpec: SessionSpec, options?: { leadLaunch?: string }) => Promise<Ack>;
}
export class SessionWorkplace {
  private readonly deps: SessionWorkplaceDeps;
  constructor(deps: SessionWorkplaceDeps) {
    this.deps = deps;
  }
  async teardownWorkspaceOnce(sessionId: string, actor?: string): Promise<"none" | "ok" | "failed"> {
    const live = this.deps.live.get(sessionId) ?? this.deps.openStopped(sessionId);
    const record = live?.record ?? this.deps.get(sessionId);
    if (!live || !record || !this.deps.worktrees || record.worktreeSha === null) return "none";
    if (!this.deps.pathExists(this.deps.worktrees.pathFor(sessionId))) return "none"; // schon entsorgt — nichts zu tun
    if (live.workspace === undefined) {
      const folded = this.deps.collaborators.workspace.foldWorkspaceState(await this.deps.store.replay(sessionId));
      if (!folded) return "none";
      live.workspace = { phase: folded.phase, manifestHash: folded.manifestHash ?? "", baseSha: record.worktreeSha, pendingApprovalId: null };
    }
    const prior = this.deps.workspaces.listJournal(sessionId).filter((row) => row.kind === "teardown").at(-1);
    if (prior) return prior.state === "failed" ? "failed" : "ok"; // genau einmal, Ergebnis bleibt
    const resolved = await this.deps.collaborators.workspace.resolveManifest(record.project, record.worktreeSha);
    if (resolved.status !== "ok" || !(resolved.manifest.teardown ?? []).length) return "ok"; // nichts deklariert
    const result = await this.deps.workspaces.runTeardown( {
      sessionId,
      project: record.project,
      manifest: resolved.manifest,
      manifestHash: live.workspace.manifestHash || resolved.manifestHash,
      worktreePath: this.deps.worktrees.pathFor(sessionId),
      actor: actor ?? null,
      emit: (kind, payload) => this.deps.emitSystem(live, kind, payload),
    });
    return result.ok ? "ok" : "failed";
  }
  async tidyWorktree(sessionId: string): Promise<void> {
    const live = this.deps.live.get(sessionId);
    const record = live?.record ?? this.deps.get(sessionId);
    if (!record || !this.deps.worktrees || record.worktreeSha === null) return;
    if (!this.deps.pathExists(this.deps.worktrees.pathFor(sessionId))) return;
    const base = { path: this.deps.worktrees.pathFor(sessionId), branch: this.deps.worktrees.branchFor(sessionId) };
    const note = async (kind: string, payload: Record<string, unknown>) => {
      if (live) await this.deps.emitSystem(live, kind, payload);
      else this.deps.logger.info(kind, { sessionId, ...payload });
    };
    const betweenTurns = record.status === "idle" || record.status === "stopped" || record.status === "error" || record.status === "parked";
    if (!betweenTurns) return void (await note("session.worktree_kept", { ...base, reason: "running" }));
    if (live?.persistentWorker) return void (await note("session.worktree_kept", { ...base, reason: "worker" }));
    try {
      if (await this.deps.worktrees.hasWork(sessionId, record.worktreeSha, record.project)) {
        await note("session.worktree_kept", { ...base, reason: "work" });
      } else {
        await this.deps.worktrees.remove(sessionId, record.project);
      }
    } catch (err) {
      await note("session.worktree_cleanup_failed", { error: err instanceof Error ? err.message : String(err) });
    }
  }
  async resolveWorkplace(
    sessionId: string,
    spec: SessionSpec,
    ctx: { workInProject: boolean; adoptsInPlace: boolean; deferCheckout?: boolean },
  ): Promise<{ mode: "worktree" | "direct"; baseline: SessionRecord["workspaceBaseline"]; explicitDirect: boolean }> {
    const inPlace = ctx.workInProject || ctx.adoptsInPlace || isLoopAdapter(spec.adapter);
    if (spec.workspaceMode === "worktree" && inPlace) {
      throw new Error("Arbeitsort „Eigener Worktree“ ist für diesen Start nicht möglich: er arbeitet immer im Projekt selbst.");
    }
    if (spec.workspaceMode !== "direct") {
      // Auch der Standard prüft: ein Checkout ohne Arbeitsbaum darf nicht still „direkt“ laufen (BUG-0362).
      const isGit = inPlace || (await this.deps.collaborators.workspace.canonicalCheckout(spec.project).catch((err: unknown) => {
        if (this.deps.collaborators.workspace.isUnusableCheckout(err)) throw err;
        return { isGit: false };
      })).isGit;
      if (spec.workspaceMode === "worktree" && (!isGit || !this.deps.worktrees)) throw new Error("Arbeitsort „Eigener Worktree“ braucht ein Git-Projekt — wähle „Projekt direkt“.");
      return { mode: inPlace ? "direct" : "worktree", baseline: null, explicitDirect: false };
    }
    const checkout = await this.deps.collaborators.workspace.canonicalCheckout(spec.project).catch((err: unknown) => {
      if (this.deps.collaborators.workspace.isUnusableCheckout(err)) throw err;
      throw new Error("Projektordner nicht lesbar — „Projekt direkt“ nicht möglich.", { cause: err });
    });
    const state = await this.deps.collaborators.workspace.checkoutState(checkout.checkoutId);
    if (state.dirty.length > 0 && spec.confirmDirty !== true) {
      const shown = state.dirty.slice(0, 5).join(", ");
      throw new Error(`Das Projekt hat ungesicherte Änderungen (${shown}${state.dirty.length > 5 ? ", …" : ""}). Direkt starten nur nach ausdrücklicher Bestätigung.`);
    }
    if (ctx.deferCheckout) return { mode: "direct", explicitDirect: true, baseline: { checkoutId: checkout.checkoutId, head: state.head, branch: state.branch, dirty: state.dirty, dirtyTruncated: state.dirtyTruncated } }; // EPIC-P117 T117.14: die Lease holt sich das vorbereitete Ziel erst beim Start — in Schritt 2 hält die Quelle den Ordner noch.
    const lease = this.deps.checkoutLeases.acquire(checkout.checkoutId, sessionId, (owner) => this.holdsCheckout(owner));
    if (!lease.ok) {
      // ADR-0081: in einem Ordner ohne Git gibt es keine Branch-/Dirty-Metadaten,
      // die ein Allein-Schreiber schützen könnte. Paralleles Schreiben ist dort
      // erlaubt — aber nur nach ausdrücklicher Bestätigung und sichtbar als
      // Mit-Nutzerschaft (checkout_tenants), nie still.
      if (checkout.isGit) {
        throw new Error(`In diesem Projekt schreibt bereits eine andere AncientVoid-Session (${lease.ownerSessionId.slice(0, 8)}). Erst beenden oder einen eigenen Worktree wählen.`);
      }
      if (spec.confirmSharedFolder !== true) {
        throw new Error(`In diesem Ordner schreibt bereits eine andere AncientVoid-Session (${lease.ownerSessionId.slice(0, 8)}). Paralleles Schreiben braucht die ausdrückliche Bestätigung „Mehrere Sessions in diesem Ordner“.`);
      }
      this.deps.checkoutLeases.addTenant(checkout.checkoutId, sessionId);
    }
    return {
      mode: "direct",
      explicitDirect: true,
      baseline: { checkoutId: checkout.checkoutId, head: state.head, branch: state.branch, dirty: state.dirty, dirtyTruncated: state.dirtyTruncated },
    };
  }
  holdsCheckout(sessionId: string): boolean {
    const record = this.deps.get(sessionId);
    return record !== undefined && !record.archived && record.status !== "stopped" && record.status !== "error" && record.status !== "interrupted";
  }
  claimDirectCheckout(session: LiveSession): string | null {
    const baseline = session.record.workspaceBaseline;
    if (session.record.workspaceMode !== "direct" || !baseline) return null;
    // ADR-0081: Mit-Nutzer eines Nicht-Git-Ordners holen sich keine exklusive Lease,
    // sondern ihre Mit-Nutzerschaft zurück (Tabelle überlebt Restart, K7).
    if (this.deps.checkoutLeases.isTenant(baseline.checkoutId, session.record.id)) {
      this.deps.checkoutLeases.addTenant(baseline.checkoutId, session.record.id);
      return null;
    }
    const lease = this.deps.checkoutLeases.acquire(baseline.checkoutId, session.record.id, (owner) => owner !== session.record.id && this.holdsCheckout(owner));
    if (lease.ok) return null;
    return this.holdsCheckout(lease.ownerSessionId)
      ? `In diesem Projekt schreibt bereits eine andere AncientVoid-Session (${lease.ownerSessionId.slice(0, 8)}).`
      : null;
  }
  async workplacePreview(project: string): Promise<{
    checkoutId: string;
    isGit: boolean;
    worktreePossible: boolean;
    branch: string | null;
    head: string | null;
    dirty: string[];
    dirtyTruncated: boolean;
    heldBy: string | null;
    /** ADR-0081: alle Sessions, die hier schon schreiben (Primär-Lease + Mit-Nutzer). */
    holders: string[];
    mainBranch: string | null;
    originMainAvailable: boolean;
  }> {
    // BUG-0171: der Zielordner darf erst beim Start entstehen. Die Vorschau ist
    // read-only und startet nichts — also sagt sie ehrlich, was passieren würde,
    // statt einen ENOENT als „Projekt nicht lesbar" durchzureichen.
    if (!this.deps.pathExists(project)) {
      throw new Error(`Ordner existiert noch nicht: ${project} — er wird beim Start angelegt, sofern sein Elternordner existiert.`);
    }
    const checkout = await this.deps.collaborators.workspace.canonicalCheckout(project);
    const state = await this.deps.collaborators.workspace.checkoutState(checkout.checkoutId);
    const lease = this.deps.checkoutLeases.get(checkout.checkoutId);
    return {
      checkoutId: checkout.checkoutId,
      isGit: checkout.isGit,
      worktreePossible: checkout.isGit && this.deps.worktrees !== undefined,
      branch: state.branch,
      head: state.head,
      dirty: state.dirty,
      dirtyTruncated: state.dirtyTruncated,
      heldBy: lease && this.holdsCheckout(lease.sessionId) ? lease.sessionId : null,
      holders: this.deps.checkoutLeases.holders(checkout.checkoutId, undefined, (id) => this.holdsCheckout(id)),
      ...(await this.mainBranchInfo(project, checkout.isGit)),
    };
  }

  /** Hauptbranch + ob `origin/<Hauptbranch>` lokal als Tracking-Ref vorliegt (read-only, kein Fetch). */
  private async mainBranchInfo(project: string, isGit: boolean): Promise<{ mainBranch: string | null; originMainAvailable: boolean }> {
    if (!isGit) return { mainBranch: null, originMainAvailable: false };
    const git = (args: string[]) => execFileAsync("git", ["-C", project, ...args]).then((r) => r.stdout.trim()).catch(() => "");
    // Dieselbe Regel wie mainBranchName (workspace): origin/HEAD, sonst „main“.
    const originHead = await git(["symbolic-ref", "--short", "refs/remotes/origin/HEAD"]);
    const branch = originHead === "" || !originHead.includes("/") ? "main" : originHead.slice(originHead.indexOf("/") + 1);
    return { mainBranch: branch, originMainAvailable: (await git(["rev-parse", "--verify", "--quiet", `refs/remotes/origin/${branch}`])) !== "" };
  }
  async workplaceStatus(sessionId: string): Promise<{
    mode: SessionRecord["workspaceMode"];
    baseline: SessionRecord["workspaceBaseline"];
    path: string;
    drift: { headMoved: boolean; branchChanged: boolean; head: string | null; branch: string | null } | null;
    leaseGeneration: number | null;
  } | undefined> {
    const record = this.deps.get(sessionId);
    if (!record) return undefined;
    const base = record.workspaceBaseline;
    const lease = base ? this.deps.checkoutLeases.get(base.checkoutId) : null;
    let drift = null;
    if (base) {
      const now = await this.deps.collaborators.workspace.checkoutState(base.checkoutId);
      drift = { headMoved: now.head !== base.head, branchChanged: now.branch !== base.branch, head: now.head, branch: now.branch };
    }
    return {
      mode: record.workspaceMode,
      baseline: base,
      path: this.deps.workdirOf(sessionId) ?? record.project,
      drift,
      leaseGeneration: lease && lease.sessionId === sessionId ? lease.generation : null,
    };
  }
  async gateWorkspace(
    session: LiveSession,
    baseSha: string,
    startSpec: SessionSpec,
    actor?: string,
  ): Promise<boolean> {
    const resolved = await this.deps.collaborators.workspace.resolveManifest(session.record.project, baseSha);
    if (resolved.status === "none") return true; // Migrationsregel: kein Manifest, kein Workspace
    if (resolved.status === "invalid") {
      await this.failWorkspace(session, resolved.manifestHash, baseSha, { step: "manifest", kind: "unknown", detail: resolved.reason, logBlobRef: null });
      return false;
    }
    const gate = this.deps.collaborators.workspace.gateManifest(resolved, session.record.project, baseSha);
    if (gate.ok) return await this.runWorkspaceSetup(session, gate.manifest, gate.manifestHash, baseSha, actor ?? null, "setup");
    if (gate.kind !== "approval_required") {
      // bei gültigem Resolver-Ergebnis unerreichbar — trotzdem laut, nie still
      await this.failWorkspace(session, resolved.manifestHash, baseSha, { step: "manifest", kind: "unknown", detail: gate.reason, logBlobRef: null });
      return false;
    }
    const approvalQueue = this.deps.workspaceApprovals ?? this.deps.approvals;
    if (!approvalQueue) {
      await this.failWorkspace(session, resolved.manifestHash, baseSha, { step: "approval", kind: "unknown", detail: "Workspace-Manifest braucht eine menschliche Freigabe — es ist keine Freigabe-Warteschlange konfiguriert.", logBlobRef: null });
      return false;
    }
    const { manifest } = gate.approval;
    const summary = `Workspace-Manifest ${gate.approval.manifestHash.slice(0, 12)}… für ${win32.basename(session.record.project)}: ${manifest.setup?.length ?? 0} Setup-Schritte, ${manifest.include?.length ?? 0} Dateien, ${manifest.services?.length ?? 0} Services`;
    const request = approvalQueue.create(session.record.id, "write", "workspace.setup", summary, false, 24 * 60 * 60 * 1000);
    this.deps.operationStore.create(request.id, session.record.id, "workspace.setup", { approval: gate.approval, startSpec }, session.record.inputRevision, actor ?? null);
    session.workspace = { phase: "approval_required", manifestHash: gate.approval.manifestHash, baseSha, pendingApprovalId: request.id };
    await this.deps.setStatus(session, "waiting_approval");
    await this.deps.emitSystem(session, "workspace.approval_required", {
      approvalId: request.id,
      manifestHash: gate.approval.manifestHash,
      project: session.record.project,
      baseSha,
    });
    return false;
  }
  async runWorkspaceSetup(
    session: LiveSession,
    manifest: WorkspaceManifest,
    manifestHash: string,
    baseSha: string,
    actor: string | null,
    kind: "setup" | "retry",
  ): Promise<boolean> {
    session.workspace = { phase: "preparing", manifestHash, baseSha, pendingApprovalId: null };
    const result = await this.deps.workspaces.runSetup(
      {
        sessionId: session.record.id,
        project: session.record.project,
        manifest,
        manifestHash,
        worktreePath: session.workdir,
        actor,
        emit: (eventKind, payload) => this.deps.emitSystem(session, eventKind, payload),
      },
      kind,
    );
    if (result.ok) {
      session.workspace.phase = "ready";
      return true;
    }
    session.workspace.phase = "failed";
    await this.deps.setStatus(session, "error"); // workspace.failed hat die Runtime bereits emittiert
    return false;
  }
  async failWorkspace(
    session: LiveSession,
    manifestHash: string | null,
    baseSha: string,
    failure: { step: string; kind: string; exitCode?: number; detail?: string; logBlobRef: string | null },
  ): Promise<void> {
    session.workspace = { phase: "failed", manifestHash: manifestHash ?? "", baseSha, pendingApprovalId: null };
    await this.deps.setStatus(session, "error");
    await this.deps.emitSystem(session, "workspace.failed", { failure, operationId: null, manifestHash });
  }
  async resolveWorkspaceSetup(op: PendingOperation, decidedByLabel?: string): Promise<Ack> {
    const session = this.deps.live.get(op.sessionId);
    if (!session) return { ok: false, detail: "session not live" };
    const { approval, startSpec } = op.payload as { approval: WorkspaceSetupApproval; startSpec: SessionSpec };
    this.deps.manifestApprovals.approve( {
      project: approval.project,
      manifestHash: approval.manifestHash,
      baseSha: approval.baseSha,
      approvedBy: decidedByLabel ?? "mensch",
    });
    const ok = await this.runWorkspaceSetup(session, approval.manifest, approval.manifestHash, approval.baseSha, decidedByLabel ?? null, "setup");
    if (!ok) return { ok: false, detail: "Workspace-Setup fehlgeschlagen — Schritt/Ursache steht im workspace.failed-Event" };
    session.workspace = { phase: "ready", manifestHash: approval.manifestHash, baseSha: approval.baseSha, pendingApprovalId: null };
    await this.deps.launchAdapter(session, startSpec);
    return { ok: true, detail: "Workspace bereit, Agent gestartet" };
  }
  async retryWorkspaceSetup(sessionId: string, actor?: string): Promise<Ack> {
    const session = this.deps.openStopped(sessionId);
    if (!session) return { ok: false, detail: "session not live" };
    if (!session.workspace) {
      const folded = this.deps.collaborators.workspace.foldWorkspaceState(await this.deps.store.replay(sessionId));
      if (!folded) return { ok: false, detail: "kein Workspace für diese Session" };
      session.workspace = { phase: folded.phase, manifestHash: folded.manifestHash ?? "", baseSha: session.record.worktreeSha ?? "", pendingApprovalId: null };
    }
    const phase = session.workspace.phase;
    if (phase !== "failed" && phase !== "needs_attention") {
      return { ok: false, detail: `Retry nur nach Fehler oder unklarem Zustand (Phase: ${phase})` };
    }
    const baseSha = session.record.worktreeSha ?? session.workspace.baseSha;
    const resolved = await this.deps.collaborators.workspace.resolveManifest(session.record.project, baseSha);
    if (resolved.status === "none") return { ok: false, detail: "am Basis-SHA existiert kein Manifest mehr" };
    if (resolved.status === "invalid") return { ok: false, detail: `Manifest ungültig: ${resolved.reason}` };
    const gate = this.deps.collaborators.workspace.gateManifest(resolved, session.record.project, baseSha);
    if (!gate.ok) {
      return { ok: false, detail: gate.kind === "invalid" ? gate.reason : "der Manifest-Hash braucht erst eine neue Freigabe (neuer Sessionstart)" };
    }
    const ok = await this.runWorkspaceSetup(session, gate.manifest, gate.manifestHash, baseSha, actor ?? null, "retry");
    if (!ok) return { ok: false, detail: "Setup erneut fehlgeschlagen — Ursache im workspace.failed-Event" };
    if (session.record.status === "error") await this.deps.setStatus(session, "stopped"); // steuerbar für den nächsten Prompt
    return { ok: true, detail: "Workspace bereit — Session ist per Prompt wieder steuerbar" };
  }
  workspaceBlocked(session: LiveSession): string | null {
    if (!session.workspace || session.workspace.phase === "ready") return null;
    return `Workspace ist nicht bereit (${session.workspace.phase}) — erst Freigabe/Retry (EPIC-P29)`;
  }
  async workspaceStatus(sessionId: string): Promise<WorkspaceStatus | null> {
    const folded = this.deps.collaborators.workspace.foldWorkspaceState(await this.deps.store.replay(sessionId));
    if (!folded) return null;
    const session = this.deps.live.get(sessionId);
    const record = this.deps.get(sessionId);
    const services = this.deps.workspaceServices.list(sessionId);
    return {
      sessionId,
      phase: (session?.workspace?.phase ?? folded.phase) as WorkspaceStatus["phase"],
      baseSha: record?.worktreeSha ?? session?.workspace?.baseSha ?? "",
      manifestHash: folded.manifestHash ?? session?.workspace?.manifestHash ?? "",
      services: services.map((row) => ( {
        id: row.service_id,
        state: row.state as WorkspaceServiceStatus["state"],
        port: row.port,
        pid: row.pid,
        ...(folded.serviceFailures[row.service_id] ? { failure: folded.serviceFailures[row.service_id] } : {}),
        updatedAt: row.updated_at,
      })),
      ...(folded.failure ? { failure: folded.failure } : {}),
      operationId: this.deps.workspaces.listJournal(sessionId).at(-1)?.id ?? null,
      updatedAt: services.at(-1)?.updated_at ?? "",
    };
  }
  workspaceService(sessionId: string, serviceId: string): { serviceId: string; state: string; port: number | null; pid: number | null } | null {
    return this.deps.workspaceServices.service(sessionId, serviceId);
  }
  async workspaceServiceLogs(sessionId: string, serviceId: string): Promise<{ serviceId: string; tail: string; truncated: boolean; updatedAt: string } | null> {
    return this.deps.workspaceServices.logs(sessionId, serviceId);
  }
  async applyToProject(
    sessionId: string,
    actor?: string,
  ): Promise<{ ok: true; into: string; commit: string; files: number } | { ok: false; detail: string }> {
    const record = this.deps.get(sessionId);
    if (!record) return { ok: false, detail: "Session unbekannt." };
    if (record.status === "working" || record.status === "starting") {
      return { ok: false, detail: "Die Session arbeitet gerade. Bitte warten, bis der Zug fertig ist." };
    }
    const session = this.deps.openStopped(sessionId) ?? this.deps.live.get(sessionId);
    if (!this.deps.worktrees || record.worktreeSha === null || !this.deps.pathExists(this.deps.worktrees.pathFor(sessionId)) || !session) {
      return { ok: false, detail: "Diese Session arbeitet direkt im Projektordner, es gibt nichts zu übernehmen." };
    }
    const message = `AncientVoid: ${record.title ?? `Session ${sessionId.slice(0, 8)}`}`;
    const result = await this.deps.worktrees.apply(sessionId, record.project, message);
    if (result.ok) {
      await this.deps.emitSystem(session, "session.applied", { into: result.into, commit: result.commit, files: result.files, actor: actor ?? null });
    }
    return result;
  }
}
