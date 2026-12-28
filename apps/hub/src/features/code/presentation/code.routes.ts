import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { basename, dirname, resolve } from "node:path";
import { AttachmentId, CodeSearchMode } from "@ancientvoid/contracts";
import {
  ActionRunner,
  createCodeFeature,
  fileMeta,
  findInFile,
  listTree,
  listZip,
  mimeOf,
  officeSections,
  offsetOfLine,
  readCodeFile,
  readCodeFileAt,
  readRange,
  resolveFile,
  searchCode,
  workspaceIdentity,
} from "../index.ts";
import { relativeDataDir } from "./relative-data-dir.ts";
import type { CodeRouteDeps } from "./route-deps.ts";
import { sendRawFile } from "./raw-file.ts";
import { registerWorkspaceTextRoute } from "./edit-text.routes.ts";
import { registerCodeSessionRoutes } from "./code-session.routes.ts";
import { ATTACHMENT_ROUTES, anhangPfad, anhangZiel, erwartetRevision, type CodeTarget } from "./code-target.ts";

/**
 * T7.6: code on the phone. Search and viewer read a session's worktree
 * (`session=`) or a project inside projectRoots (`project=`); actions run
 * only in a session's worktree. Everything local — no search egress.
 * EPIC-P112 T112.29: Session-/Diagnose-Routen in code-session.routes.ts.
 */
export function registerCodeRoutes(app: FastifyInstance, ctx: CodeRouteDeps): void {
  const { deps, projectRoots, sessions, sessionDiff, io } = ctx;
  const code = createCodeFeature({ projectRoots, io });
  const runner = new ActionRunner({ record: (sessionId, events) => sessions.recordHubEvents(sessionId, events) });
  ctx.followActions?.(runner);
  app.decorate("stopActions", (sessionId?: string) => (sessionId === undefined ? runner.stopAll() : runner.stopSession(sessionId)));

  async function target(req: FastifyRequest, reply: FastifyReply): Promise<CodeTarget | null> {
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
    if (q.sha) {
      const hist = await readCodeFileAt(t.root, q.path, q.sha, t.identity);
      if (!hist) return reply.code(404).send({ error: "file not found at revision, not a blob, or outside the workspace" });
      return hist;
    }
    let changed: { additions: number; deletions: number } | null = null;
    if (t.identity.kind === "session") {
      const diff = await sessionDiff.diff(t.root, t.base).catch(() => null);
      const touched = [...(diff?.commits ?? []).flatMap((c) => c.files), ...(diff?.files ?? [])].filter((f) => f.path === q.path);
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

  registerWorkspaceTextRoute(app, target, code.saveWorkspaceText, deps.dataDir);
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

  app.get("/api/code/raw", async (req, reply) => {
    const q = req.query as { path?: string; rev?: string; download?: string };
    if (!q.path) return reply.code(400).send({ error: "path required" });
    const t = await target(req, reply);
    if (!t) return;
    const anhang = anhangZiel(t, q.path, deps.attachments);
    if (t.attachment && !anhang) return reply.code(404).send({ error: "attachment path mismatch" });
    const file = await resolveFile(t.root, anhang ? anhang.id : q.path);
    if (!file) return reply.code(404).send({ error: "file not found, not a regular file, or outside the workspace" });
    const revision = anhang?.id ?? file.revision;
    if (q.rev && q.rev !== revision) return reply.code(409).send({ error: "Die Datei hat sich geändert — neu laden.", revision });
    const { mime, family } = mimeOf(anhang?.name ?? file.rel);
    return sendRawFile(
      reply,
      { real: file.real, size: file.size, revision, name: anhang?.name ?? basename(file.rel), mime: family === null && mime === "application/octet-stream" ? "application/octet-stream" : mime },
      { download: q.download === "1", io },
    );
  });

  registerCodeSessionRoutes(app, ctx, { code, runner, target });
}
