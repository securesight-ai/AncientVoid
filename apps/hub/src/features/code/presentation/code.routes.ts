import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { realpath } from "node:fs/promises";
import { z } from "zod";
import { basename, dirname, resolve } from "node:path";
import { AttachmentId, CodeSearchMode, type ActionDefinition, type AttachmentRecord, type WorkspaceIdentity } from "@ancientvoid/contracts";
import {
  ActionRunner, BUILTIN_ACTIONS, FEEDBACK_MAX_ITEMS, FEEDBACK_NOTE_MAX_CHARS, composeFileFeedback, createCodeFeature,
  detectedActions,
  resolveFeedbackItems, fileMeta, findInFile, listTree, listZip, mimeOf, officeSections, offsetOfLine,
  readCodeFile, readCodeFileAt, readRange, resolveFile, searchCode, workspaceIdentity,
} from "../index.ts";
import { getSessionDiff } from "../../../modules/session-diff.ts";
import { relativeDataDir } from "./relative-data-dir.ts";
import type { RouteContext } from "../../../route-context.ts";
import { sendRawFile } from "./raw-file.ts";

interface Target {
  root: string;
  identity: WorkspaceIdentity;
  base: string | null;
  /** EPIC-P92: ein Anhang als Datei — Wurzel ist der Anhang-Speicher, `path` muss die Id sein. */
  attachment?: AttachmentRecord;
}

/** Mit `attachment=` gemeint: nur die Lese-Wege des Betrachters (meta, range, line, find, raw, archive, office), kein Baum und keine Diagnose. */
const ATTACHMENT_ROUTES = new Set(["/api/code/meta", "/api/code/range", "/api/code/line", "/api/code/find", "/api/code/raw", "/api/code/archive", "/api/code/office"]);

/**
 * T7.6: code on the phone. Search and viewer read a session's worktree
 * (`session=`) or a project inside projectRoots (`project=`); actions run
 * only in a session's worktree. Everything local — no search egress.
 */
export function registerCodeRoutes(app: FastifyInstance, ctx: RouteContext): void {
  const { deps, projectRoots, callerLabel, session: sessions } = ctx;
  // T106.57: die Fläche bindet ihren eigenen Pfad-Schutz an die Wurzeln des Hubs.
  const code = createCodeFeature({ projectRoots });
  const runner = new ActionRunner({ record: (sessionId, events) => deps.session.recordHubEvents(sessionId, events) });

  async function target(req: FastifyRequest, reply: FastifyReply): Promise<Target | null> {
    const q = req.query as { session?: string; project?: string; vault?: string; attachment?: string };
    if (q.attachment !== undefined) {
      if (!ATTACHMENT_ROUTES.has(req.routeOptions.url ?? "")) {
        await reply.code(400).send({ error: "Anhänge haben keinen Dateibaum — nur meta, range, line, find, raw, archive, office." });
        return null;
      }
      const id = AttachmentId.safeParse(q.attachment);
      const record = id.success ? deps.attachments?.get(id.data) : undefined;
      if (!record || !deps.attachments) {
        await reply.code(404).send({ error: "unknown attachment" });
        return null;
      }
      const root = dirname(deps.attachments.pathOf(record.id));
      return { root, base: null, identity: { kind: "project", sessionId: null, root, branch: null, head: null, base: null }, attachment: record };
    }
    if (q.session) {
      const record = sessions.get(q.session);
      const root = record ? sessions.workdirOf(q.session) : undefined;
      if (!record || !root) {
        await reply.code(404).send({ error: "unknown session" });
        return null;
      }
      return { root, base: record.worktreeSha, identity: await workspaceIdentity(root, { id: record.id, base: record.worktreeSha }) };
    }
    if (q.project) {
      if (!(await code.isProjectAllowed(q.project))) {
        await reply.code(422).send({ error: "project path is outside the configured projectRoots" });
        return null;
      }
      const root = resolve(q.project);
      return { root, base: null, identity: await workspaceIdentity(root, null) };
    }
    if (q.vault !== undefined) {
      // EPIC-P49 (ADR-0063 §3): der Vault-Root als drittes Ziel — Viewer/Range/Raw
      // des Projekt-Explorers arbeiten unverändert, der Root kommt aus den Einstellungen.
      const root = deps.settings?.get("vault.root") ?? null;
      if (!root) {
        await reply.code(422).send({ error: "no vault folder configured" });
        return null;
      }
      return { root, base: null, identity: await workspaceIdentity(root, null) };
    }
    await reply.code(400).send({ error: "session or project query param required" });
    return null;
  }

  app.get("/api/code/search", async (req, reply) => {
    const q = req.query as { q?: string; mode?: string };
    if (!q.q || q.q.length > 200) return reply.code(400).send({ error: "q required (max 200 chars)" });
    const mode = CodeSearchMode.safeParse(q.mode ?? "text");
    if (!mode.success) return reply.code(400).send({ error: "mode must be text or symbol" });
    const t = await target(req, reply);
    if (!t) return;
    const exclude = deps.dataDir ? [relativeDataDir(t.root, deps.dataDir)].filter((d): d is string => d !== undefined) : [];
    try {
      return { identity: t.identity, ...(await searchCode(t.root, q.q, { mode: mode.data, exclude })) };
    } catch (err) {
      return reply.code(422).send({ error: err instanceof Error ? err.message : "Suche fehlgeschlagen" });
    }
  });

  app.get("/api/code/file", async (req, reply) => {
    const q = req.query as { path?: string; sha?: string };
    if (!q.path) return reply.code(400).send({ error: "path required" });
    const t = await target(req, reply);
    if (!t) return;
    // BUG-0191: Historie-Blob @ Commit — kein Worktree-Stand.
    if (q.sha) {
      const hist = await readCodeFileAt(t.root, q.path, q.sha, t.identity);
      if (!hist) return reply.code(404).send({ error: "file not found at revision, not a blob, or outside the workspace" });
      return hist;
    }
    let changed: { additions: number; deletions: number } | null = null;
    if (t.identity.kind === "session") {
      const diff = await getSessionDiff(t.root, t.base).catch(() => null);
      // AC-P2-1: eine Datei kann in Commits UND uncommittet geändert
      // sein — die +/- einer Datei sind die Summe über alle Abschnitte.
      const touched = [...(diff?.commits ?? []).flatMap((c) => c.files), ...(diff?.files ?? [])].filter(
        (f) => f.path === q.path,
      );
      if (touched.length > 0) {
        changed = touched.reduce(
          (acc, f) => ({ additions: acc.additions + f.additions, deletions: acc.deletions + f.deletions }),
          { additions: 0, deletions: 0 },
        );
      }
    }
    const file = await readCodeFile(t.root, q.path, t.identity, changed);
    if (!file) return reply.code(404).send({ error: "file not found, not a regular file, or outside the workspace" });
    return file;
  });

  // EPIC-P46 (ADR-0058): Projekt-Explorer. Gleiche Zielwahl (session=/project=) und Containment wie oben.
  app.get("/api/code/tree", async (req, reply) => {
    const q = req.query as { path?: string; offset?: string; limit?: string; ignored?: string };
    const t = await target(req, reply);
    if (!t) return;
    const listing = await listTree(t.root, q.path ?? "", t.identity, {
      offset: Number(q.offset ?? 0) || 0,
      ...(Number(q.limit) > 0 ? { limit: Number(q.limit) } : {}),
      ignored: q.ignored === "1",
    });
    return listing ?? reply.code(404).send({ error: "Ordner nicht gefunden, nicht lesbar oder außerhalb des Projekts" });
  });

  app.get("/api/code/meta", async (req, reply) => {
    const q = req.query as { path?: string };
    if (!q.path) return reply.code(400).send({ error: "path required" });
    const t = await target(req, reply);
    if (!t) return;
    if (!anhangPfad(t, q.path)) return reply.code(404).send({ error: "attachment path mismatch" });
    const meta = await fileMeta(t.root, q.path, t.identity, t.attachment?.name);
    if (!meta) return reply.code(404).send({ error: "file not found, not a regular file, or outside the workspace" });
    // Ein Anhang ist inhaltsadressiert: die Id ist die Revision — Raw prüft dagegen, Download trägt sie.
    return t.attachment ? { ...meta, revision: t.attachment.id } : meta;
  });

  app.get("/api/code/range", async (req, reply) => {
    const q = req.query as { path?: string; offset?: string; length?: string; rev?: string; as?: string; encoding?: string };
    if (!q.path) return reply.code(400).send({ error: "path required" });
    if (q.as !== "text" && q.as !== "bytes") return reply.code(400).send({ error: "as must be text or bytes" });
    const encoding = q.encoding === "utf-16le" || q.encoding === "utf-16be" ? q.encoding : "utf-8";
    const t = await target(req, reply);
    if (!t) return;
    if (!anhangPfad(t, q.path)) return reply.code(404).send({ error: "attachment path mismatch" });
    if (t.attachment && q.rev && q.rev !== t.attachment.id) return reply.code(409).send({ error: "Die Datei hat sich geändert — neu laden.", revision: t.attachment.id });
    const res = await readRange(t.root, q.path, {
      offset: Number(q.offset ?? 0) || 0,
      ...(Number(q.length) > 0 ? { length: Number(q.length) } : {}),
      ...(q.rev && !t.attachment ? { revision: q.rev } : {}),
      as: q.as,
      encoding,
    });
    if (res.ok) return t.attachment ? { ...res.range, revision: t.attachment.id } : res.range;
    if (res.reason === "revision_changed") return reply.code(409).send({ error: "Die Datei hat sich geändert — neu laden.", revision: res.revision });
    return reply.code(404).send({ error: "file not found, not a regular file, or outside the workspace" });
  });

  /** Zeilensprung: Byte-Offset des Zeilenanfangs (nur gegen die genannte Revision gültig). */
  app.get("/api/code/line", async (req, reply) => {
    const q = req.query as { path?: string; line?: string; rev?: string };
    const line = Number(q.line);
    if (!q.path || !Number.isInteger(line) || line < 1) return reply.code(400).send({ error: "path and line (>=1) required" });
    const t = await target(req, reply);
    if (!t) return;
    const meta = await fileMeta(t.root, q.path, t.identity);
    if (!meta) return reply.code(404).send({ error: "file not found, not a regular file, or outside the workspace" });
    const erwartet = erwartetRevision(t, meta.revision);
    if (q.rev && q.rev !== erwartet) return reply.code(409).send({ error: "Die Datei hat sich geändert — neu laden.", revision: erwartet });
    const file = await resolveFile(t.root, q.path);
    const offset = file ? await offsetOfLine(file.real, meta.encoding, meta.bomBytes, meta.bytes, line) : null;
    if (offset === null) return reply.code(404).send({ error: `Die Datei hat weniger als ${line} Zeilen.` });
    return { revision: erwartet, line, offset };
  });

  /** Textsuche in der ganzen Datei (hostseitig), nicht nur im geladenen Abschnitt. */
  app.get("/api/code/find", async (req, reply) => {
    const q = req.query as { path?: string; q?: string; from?: string; rev?: string; cs?: string };
    if (!q.path || !q.q || q.q.length > 200) return reply.code(400).send({ error: "path and q (max 200 chars) required" });
    const t = await target(req, reply);
    if (!t) return;
    const meta = await fileMeta(t.root, q.path, t.identity);
    if (!meta || meta.family !== "text") return reply.code(404).send({ error: "Textdatei nicht gefunden" });
    const erwartet = erwartetRevision(t, meta.revision);
    if (q.rev && q.rev !== erwartet) return reply.code(409).send({ error: "Die Datei hat sich geändert — neu laden.", revision: erwartet });
    const res = await findInFile(t.root, q.path, {
      query: q.q,
      from: Number(q.from ?? 0) || 0,
      ...(q.rev && !t.attachment ? { revision: q.rev } : {}),
      encoding: meta.encoding,
      bomBytes: meta.bomBytes,
      caseSensitive: q.cs === "1",
    });
    if (res.ok) return t.attachment ? { ...res, revision: t.attachment.id } : res;
    if (res.reason === "revision_changed") return reply.code(409).send({ error: "Die Datei hat sich geändert — neu laden.", revision: res.revision });
    return reply.code(404).send({ error: "file not found" });
  });

  app.get("/api/code/archive", async (req, reply) => {
    const q = req.query as { path?: string };
    if (!q.path) return reply.code(400).send({ error: "path required" });
    const t = await target(req, reply);
    if (!t) return;
    if (!anhangPfad(t, q.path)) return reply.code(404).send({ error: "attachment path mismatch" });
    const res = await listZip(t.root, q.path);
    return res.ok ? res : reply.code(res.reason === "not_found" ? 404 : 422).send({ error: res.detail });
  });

  app.get("/api/code/office", async (req, reply) => {
    const q = req.query as { path?: string };
    if (!q.path) return reply.code(400).send({ error: "path required" });
    const t = await target(req, reply);
    if (!t) return;
    if (!anhangPfad(t, q.path)) return reply.code(404).send({ error: "attachment path mismatch" });
    const res = await officeSections(t.root, q.path, t.attachment?.name);
    return res.ok ? res : reply.code(res.reason === "not_found" ? 404 : 422).send({ error: res.detail });
  });

  /** Originalbytes mit Range-Unterstützung (Medien-Seek, Download). Immer als passiver Inhalt: nosniff + Sandbox-CSP. */
  app.get("/api/code/raw", async (req, reply) => {
    const q = req.query as { path?: string; rev?: string; download?: string };
    if (!q.path) return reply.code(400).send({ error: "path required" });
    const t = await target(req, reply);
    if (!t) return;
    const anhang = anhangZiel(t, q.path);
    if (t.attachment && !anhang) return reply.code(404).send({ error: "attachment path mismatch" });
    const file = await resolveFile(t.root, anhang ? anhang.id : q.path);
    if (!file) return reply.code(404).send({ error: "file not found, not a regular file, or outside the workspace" });
    // Ein Anhang ist inhaltsadressiert: seine Id ist die Revision — unveränderlich, ideal für ETag.
    const revision = anhang?.id ?? file.revision;
    if (q.rev && q.rev !== revision) return reply.code(409).send({ error: "Die Datei hat sich geändert — neu laden.", revision });
    const { mime, family } = mimeOf(anhang?.name ?? file.rel);
    return sendRawFile(
      reply,
      { real: file.real, size: file.size, revision, name: anhang?.name ?? basename(file.rel), mime: family === null && mime === "application/octet-stream" ? "application/octet-stream" : mime },
      { download: q.download === "1" },
    );
  });

  // ---- Diagnosen und Projekt-Freigabe (EPIC-P46 T46.7, ADR-0058 §9) -----------------------------------------
  /** EPIC-P92: bei einem Anhang-Ziel ist nur die Id selbst der Pfad — kein Blättern im Speicher. */
  /** BUG-0299: Bei einem Anhang ist die Id die Revision (wie in meta und raw) — range, line und find dürfen keinen FS-Hash verlangen. */
  function erwartetRevision(t: Target, dateiRevision: string): string {
    return t.attachment?.id ?? dateiRevision;
  }

  function anhangPfad(t: Target, pfad: string): boolean {
    return !t.attachment || pfad === t.attachment.id;
  }

  /** BUG-0301 (EPIC-P92 §3.7): Relatives Geschwisterkind eines Markdown-Anhangs — aufgelöst über die Quelle (Session + Speicherpfad), damit das Bild aus dem gleichen Fundort kommt. Alles andere bleibt abgewiesen. */
  function anhangZiel(t: Target, pfad: string): AttachmentRecord | null {
    if (!t.attachment) return null;
    if (pfad === t.attachment.id) return t.attachment;
    const quelle = t.attachment.source;
    if (!quelle || /^[a-z][a-z0-9+.-]*:/i.test(pfad) || pfad.startsWith("/") || pfad.includes("\\") || pfad.includes("\0")) return null;
    const auf = resolve("/", dirname(quelle.path), pfad).slice(1);
    if (!auf || auf.startsWith("../")) return null;
    return deps.attachments?.bySource(quelle.sessionId, auf) ?? null;
  }

  /** Freigabe gilt für das Projekt (bei Sessions das Hauptprojekt, nicht der Worktree). */
  async function trustKey(t: Target): Promise<string> {
    const project = t.identity.sessionId ? sessions.get(t.identity.sessionId)?.project : undefined;
    return realpath(project ?? t.root).catch(() => project ?? t.root);
  }

  app.get("/api/diagnostics/trust", async (req, reply) => {
    const t = await target(req, reply);
    if (!t) return;
    const key = await trustKey(t);
    return deps.trust ? deps.trust.get(key) : { trusted: false, project: key, by: null, at: null };
  });

  app.post("/api/diagnostics/trust", async (req, reply) => {
    if (req.policy?.decision === "approve") return reply.code(403).send({ error: "Projekte gibt ein Mensch frei." });
    const body = z.object({ trusted: z.boolean() }).safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: "trusted (boolean) required" });
    if (!deps.trust) return reply.code(501).send({ error: "Projekt-Freigaben sind auf diesem Hub nicht eingerichtet." });
    const t = await target(req, reply);
    if (!t) return;
    return deps.trust.set(await trustKey(t), body.data.trusted, callerLabel(req) ?? null);
  });

  /** Prüfen nur auf ausdrückliche Anfrage — das bloße Öffnen einer Datei startet keinen Prüfer. */
  app.post("/api/diagnostics/run", async (req, reply) => {
    const q = req.query as { path?: string };
    if (!q.path) return reply.code(400).send({ error: "path required" });
    const t = await target(req, reply);
    if (!t) return;
    const trusted = deps.trust ? deps.trust.get(await trustKey(t)).trusted : false;
    const result = await deps.diagnostics.runDiagnostics(t.root, q.path, { trusted });
    return result ?? reply.code(404).send({ error: "file not found, not a regular file, or outside the workspace" });
  });

  // ---- Datei-Feedback an eine Session (EPIC-P46 T46.8, ADR-0058 §11) ---------------------------------------
  const FeedbackBody = z.object({
    items: z
      .array(
        z.object({
          path: z.string().min(1),
          revision: z.string().min(1),
          startLine: z.number().int().positive(),
          endLine: z.number().int().positive(),
          note: z.string().max(FEEDBACK_NOTE_MAX_CHARS),
          diagnostic: z.object({ code: z.string().nullable(), message: z.string().max(2000), source: z.string().max(100) }).optional(),
        }),
      )
      .min(1)
      .max(FEEDBACK_MAX_ITEMS),
    /** Empfänger; Standard = die Session, deren Worktree angezeigt wird. */
    targetSessionId: z.string().min(1).optional(),
    operationId: z.string().min(8).max(128).optional(),
  });

  async function feedbackPrepare(req: FastifyRequest, reply: FastifyReply) {
    const { id } = req.params as { id: string };
    if (req.policy?.decision === "approve") {
      await reply.code(403).send({ error: "Datei-Feedback versendet ein Mensch." });
      return null;
    }
    const record = sessions.get(id);
    const root = record ? sessions.workdirOf(id) : undefined;
    if (!record || !root) {
      await reply.code(404).send({ error: "unknown session" });
      return null;
    }
    const body = FeedbackBody.safeParse(req.body);
    if (!body.success) {
      await reply.code(400).send({ error: "invalid feedback input", issues: body.error.issues });
      return null;
    }
    const identity = await workspaceIdentity(root, { id, base: record.worktreeSha });
    const items = await resolveFeedbackItems(root, identity, body.data.items.map((i) => ({ ...i, diagnostic: i.diagnostic })));
    return { body: body.data, items, prompt: composeFileFeedback(items, identity.head), id };
  }

  app.post("/api/sessions/:id/files/feedback/preview", async (req, reply) => {
    const prep = await feedbackPrepare(req, reply);
    if (!prep) return;
    return { prompt: prep.prompt, stale: prep.items.filter((i) => i.stale).map((i) => ({ path: i.path, reason: i.staleReason })) };
  });

  app.post("/api/sessions/:id/files/feedback/send", async (req, reply) => {
    const prep = await feedbackPrepare(req, reply);
    if (!prep) return;
    const stale = prep.items.filter((i) => i.stale);
    if (stale.length > 0) {
      return reply.code(422).send({ ok: false, detail: `Veraltete Befunde zuerst neu auswählen: ${stale.map((s) => `${s.path} (${s.staleReason})`).join("; ")}` });
    }
    if (!prep.body.operationId) return reply.code(400).send({ error: "operationId required" });
    const target = prep.body.targetSessionId ?? prep.id;
    if (!sessions.get(target)) return reply.code(404).send({ ok: false, detail: "Empfänger-Session unbekannt" });
    try {
      const ack = await deps.session.steer(target, { kind: "prompt", text: prep.prompt }, callerLabel(req) ?? undefined, { inputId: prep.body.operationId, allowSecrets: true });
      return ack.ok ? { ok: true } : reply.code(422).send({ ok: false, detail: ack.detail ?? "Versand fehlgeschlagen" });
    } catch (err) {
      return reply.code(422).send({ ok: false, detail: err instanceof Error ? err.message : "Versandfehler" });
    }
  });

  async function actionsFor(sessionId: string): Promise<{ root: string; actions: ActionDefinition[] } | null> {
    const root = sessions.workdirOf(sessionId);
    if (!root || !sessions.get(sessionId)) return null;
    const configured = deps.actions ?? [];
    const seen = new Set<string>();
    const actions = [...configured, ...(await detectedActions(root)), ...BUILTIN_ACTIONS].filter((a) => !seen.has(a.id) && seen.add(a.id));
    return { root, actions };
  }

  app.get("/api/sessions/:id/actions", async (req, reply) => {
    const { id } = req.params as { id: string };
    const found = await actionsFor(id);
    if (!found) return reply.code(404).send({ error: "unknown session" });
    return { actions: found.actions, runs: runner.list(id) };
  });

  app.get("/api/sessions/:id/actions/runs/:runId", async (req, reply) => {
    const { id, runId } = req.params as { id: string; runId: string };
    const run = runner.get(id, runId);
    return run ?? reply.code(404).send({ error: "unknown run" });
  });

  app.post("/api/sessions/:id/actions/runs/:runId/stop", async (req, reply) => {
    const { id, runId } = req.params as { id: string; runId: string };
    if (!runner.get(id, runId)) return reply.code(404).send({ error: "unknown run" });
    if (!runner.stop(id, runId)) return reply.code(409).send({ error: "Der Befehl läuft nicht mehr." });
    return reply.code(202).send(runner.get(id, runId));
  });

  app.post("/api/sessions/:id/actions/:action", async (req, reply) => {
    const { id, action } = req.params as { id: string; action: string };
    const body = (req.body ?? {}) as { params?: Record<string, unknown> };
    const found = await actionsFor(id);
    if (!found) return reply.code(404).send({ error: "unknown session" });
    const def = found.actions.find((a) => a.id === action);
    if (!def) return reply.code(404).send({ error: "unknown action" });
    const params: Record<string, string> = {};
    for (const [k, v] of Object.entries(body.params ?? {})) {
      if (typeof v !== "string") return reply.code(400).send({ error: `Parameter „${k}“ muss Text sein.` });
      if (v !== "") params[k] = v;
    }
    try {
      const run = await runner.start(id, found.root, def, params, callerLabel(req));
      return reply.code(202).send(run);
    } catch (err) {
      return reply.code(409).send({ error: err instanceof Error ? err.message : "Aktion nicht gestartet" });
    }
  });
}
