import { FILE_EDIT_MAX_BYTES, FileTextUpdate, type WorkspaceIdentity } from "@ancientvoid/contracts";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { CodeApi } from "../index.ts";

export function registerWorkspaceTextRoute(
  app: FastifyInstance,
  target: (req: FastifyRequest, reply: FastifyReply) => Promise<{ root: string; identity: WorkspaceIdentity } | null>,
  saveWorkspaceText: CodeApi["saveWorkspaceText"],
  dataDir?: string,
): void {
  app.put("/api/code/file", { bodyLimit: 6 * FILE_EDIT_MAX_BYTES + 1024 }, async (req, reply) => {
    const q = req.query as { path?: string; project?: string; session?: string; sha?: string; vault?: string; attachment?: string };
    const body = FileTextUpdate.safeParse(req.body);
    if (typeof q.path !== "string" || !q.path || !body.success || q.sha !== undefined || q.vault !== undefined || q.attachment !== undefined || Boolean(q.session) === Boolean(q.project)) {
      return reply.code(400).send({ error: "Dateipfad, Arbeitsordner, Revision und Text erforderlich." });
    }
    const t = await target(req, reply);
    if (!t) return;
    try {
      const result = await saveWorkspaceText(t.root, q.path, t.identity, body.data, dataDir);
      if (result === "saved") return reply.code(204).send();
      if (result === "stale") return reply.code(409).send({ error: "Die Datei wurde auf dem Laufwerk geändert. Kopiere deinen Entwurf und lade die aktuelle Datei neu." });
      if (result === "too_large") return reply.code(413).send({ error: "Die Datei ist zu groß. Der Editor speichert bis zu 512 KiB." });
      if (result === "unsupported") return reply.code(422).send({ error: "Die Datei ist kein unterstützter Text oder enthält gemischte Zeilenenden." });
    } catch (error) {
      const { code } = error as NodeJS.ErrnoException;
      if (code === "EACCES" || code === "EPERM" || code === "EROFS") return reply.code(403).send({ error: "Die Datei ist schreibgeschützt." });
      if (code !== "ENOENT" && code !== "ENOTDIR" && code !== "ELOOP") throw error;
    }
    return reply.code(404).send({ error: "Datei nicht gefunden oder außerhalb des beschreibbaren Arbeitsordners." });
  });
}
