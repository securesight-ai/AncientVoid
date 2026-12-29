/**
 * EPIC-P112 T112.52 — Sessions-HTTP: Liste/Create/Events/Diff + Unterregistrierung.
 * Steer/Queue → session-steer.routes.ts; Mutationen → session-mutate.routes.ts.
 */
import type { DraftRepository } from "../application/ports.ts";
import { blindAblehnung } from "../application/bildfaehigkeit.ts";
import { ActivityReport, deriveSessionStand, LOOP_ARG, loopAdapterId, PULL_REQUEST_NOT_MEASURED, WORK_STATE_NOT_MEASURED } from "@ancientvoid/contracts";
import type { FastifyInstance } from "fastify";
import { allowsSecrets, isSecretHeld, sendHold } from "./secret-hold.ts";
import type { PcLiveLookup, ProjectPathGuard } from "../application/ports.ts";
import type { SessionsApi } from "../application/api.ts";
import { CreateSessionBody } from "./route-bodies.ts";
import { internalArgsRefusal } from "../domain/technical-target.ts";
import { quellenAusSchritten } from "../domain/quellen.ts";
import { letzteFrageUndAntwort, sitzungRuht } from "../domain/folgefragen-zeilen.ts";

/** So viele Werkzeugschritte höchstens liest die Quellen-Abfrage pro Antwort. */
const folgefragenMerker = new Map<string, readonly string[]>();
const QUELLEN_SCHRITTE = 500;
import type { SessionsRouteDeps } from "./route-deps.ts";
import { registerSessionMutateRoutes } from "./session-mutate.routes.ts";
import { registerSessionSteerRoutes } from "./session-steer.routes.ts";
import { registerPlanRoutes } from "./plan.routes.ts";
import { sideStatusOf, type SideAutomationsLookup } from "./side-status.ts";
import type { PullRequestLookup, WorkStateLookup } from "../application/session-samples.ts";

type EnsureProjectDir = (projectPath: string, roots: readonly string[]) => Promise<{ created: boolean; path: string }>;

/** Session lifecycle, events, steering, diff and budget. T106.67: SessionsRouteDeps statt RouteContext. */
export function registerSessionsRoutes(
  app: FastifyInstance,
  api: SessionsApi,
  ctx: SessionsRouteDeps,
  pcLive: PcLiveLookup | undefined,
  sideAutomations: SideAutomationsLookup | undefined,
  projectPolicy: { isProjectPathAllowed: ProjectPathGuard; ensureProjectDir: EnsureProjectDir; drafts: DraftRepository },
  workStates: WorkStateLookup | undefined = undefined,
  pullRequests: PullRequestLookup | undefined = undefined,
): void {
  const { isProjectPathAllowed, ensureProjectDir } = projectPolicy;
  /** T7.10: uploaded ids → what the adapter gets (waits for extraction). */
  async function resolveAttachments(ids: string[]) {
    if (!ctx.deps.attachments) throw new Error("Anhänge sind auf diesem Hub nicht eingerichtet.");
    return ctx.deps.attachments.resolve(ids);
  }
  /**
   * Ein Gebrauch bindet den Anhang an die Sitzung (BUG-0383, Folge): ein Hochladen für sich
   * weiß nicht, welches Gespräch ihn braucht. Scheitert die Bindung, bleibt die Sitzung
   * bestehen — gemeldet wird der Fall, damit das Aufräumen nicht still unvollständig ist.
   */
  async function bindAttachments(ids: string[], sessionId: string) {
    try {
      await ctx.deps.attachments?.bind(ids, sessionId);
    } catch (err) {
      app.log.warn({ err, sessionId }, "Anhang-Bindung fehlgeschlagen — Aufräumen bleibt unvollständig");
    }
  }
  const { projectRoots, hostId, catalogRootFor, callerLabel, withAttachCmd, sessionDiff } = ctx;

  app.get("/api/sessions", async () => {
    const all = api.list();
    // EPIC-P123 T123.2: Der Arbeitsstand kommt aus dem Speicher; die Messung läuft im Hintergrund, die Liste wartet nie.
    workStates?.refresh();
    pullRequests?.refresh();
    return Promise.all(
      all.map(async (session) => {
        const facts = {
          sideStatus: sideStatusOf(api, session, sideAutomations, all),
          workState: workStates?.get(session.id) ?? WORK_STATE_NOT_MEASURED,
          pullRequest: pullRequests?.get(session.id) ?? PULL_REQUEST_NOT_MEASURED,
        };
        return { ...(await withAttachCmd(session)), planProgress: api.planProgress(session.id), ...facts, stand: deriveSessionStand({ status: session.status, doneAt: session.doneAt, ...facts }) };
      }),
    );
  });
  registerPlanRoutes(app, api);
  app.post("/api/sessions/:id/activity", async (req, reply) => {
    const parsed = ActivityReport.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: "invalid activity" });
    const ack = await api.activity((req.params as { id: string }).id, parsed.data);
    return reply.code(ack.ok ? 200 : 422).send(ack);
  });

  app.get("/api/sessions/:id", async (req, reply) => {
    const { id } = req.params as { id: string };
    // A mirror session pulls its delta on read (ADR-0011 Erweiterung):
    // the PWA polls this route while the chat is open — new opencode
    // messages become events and go out over the WS immediately.
    if (api.get(id)?.controlMode === "mirror") {
      await api.refreshMirror(id).catch(() => undefined);
    }
    const session = api.get(id);
    if (!session) return reply.code(404).send({ error: "unknown session" });
    const originIntent = await api.sessionOrigin(session);
    const facts = {
      sideStatus: sideStatusOf(api, session, sideAutomations, api.list()),
      workState: workStates?.get(id) ?? WORK_STATE_NOT_MEASURED,
      pullRequest: pullRequests?.get(id) ?? PULL_REQUEST_NOT_MEASURED,
    };
    return { ...(await withAttachCmd(session)), originIntent, openActivities: api.openActivities(id), ...(await api.planView(id)), ...facts, stand: deriveSessionStand({ status: session.status, doneAt: session.doneAt, ...facts }) };
  });

  app.post("/api/sessions", async (req, reply) => {
    const parsed = CreateSessionBody.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "invalid session spec", issues: parsed.error.issues });
    }
    if (!parsed.data.adapter && !parsed.data.loop) {
      return reply.code(400).send({ error: "invalid session spec: adapter oder loop ist Pflicht" });
    }
    if (parsed.data.adapter && parsed.data.loop) {
      return reply.code(400).send({ error: "invalid session spec: entweder adapter oder loop, nicht beides" });
    }
    // ADR-0155 §3: `args.turnModel`/`args.oneTurn`/`args.secondOpinion` setzt nur der Hub — vor jedem Ordner, Antrag und Start.
    const internal = internalArgsRefusal(parsed.data.args);
    if (internal) return reply.code(422).send({ error: internal });
    // T1.5-4/AC-P1.5-5: a client (a phone on the tailnet) never gets to
    // start a session outside the configured roots — ADR-0001's allowlist
    // pattern ("never trust a client-supplied path at face value").
    // Symlink escapes are resolved away, not just string-prefix-checked.
    if (!(await isProjectPathAllowed(parsed.data.project, projectRoots))) {
      return reply.code(422).send({ error: "project path is outside the configured projectRoots" });
    }
    // BUG-0171: ein Ziel innerhalb einer erlaubten Wurzel darf noch fehlen. Vorher
    // war die Antwort "outside the configured projectRoots" — nachweislich falsch.
    // Jetzt: eine Ordner-Ebene anlegen, oder ehrlich sagen, was fehlt.
    try {
      await ensureProjectDir(parsed.data.project, projectRoots);
    } catch (err) {
      return reply.code(422).send({ error: err instanceof Error ? err.message : "Projektpfad nicht verwendbar" });
    }
    // AC-P19-8: `loops.start` ist in der Policy-Tabelle nur für Menschen erlaubt (der Hook hat den Rest schon mit 403 beendet).
    // Der Loop wird zur Session des internen Adapters `loop:<id>`; seine Auswahl steht in `args.loop`.
    let body: typeof parsed.data & { adapter: string } = { ...parsed.data, adapter: parsed.data.adapter ?? "" };
    if (parsed.data.loop) {
      try {
        ctx.loops.assertStartable(parsed.data.loop);
      } catch (err) {
        return reply.code(422).send({ error: err instanceof Error ? err.message : "loop not startable" });
      }
      const { loop, ...rest } = parsed.data;
      const loopGoal = rest.prompt !== undefined ? { goal: rest.prompt } : {};
      body = { ...rest, adapter: loopAdapterId(loop.id), args: { ...rest.args, [LOOP_ARG]: ctx.loops.toStartSpec(loop, { project: rest.project, ...loopGoal }) } };
      // BUG-0335: eine Loop-Session ohne Prompt-Text heißt nach ihrem Ziel — die Karte sagt nicht „ohne Auftrag“.
      if (!body.title && !rest.prompt?.trim()) body.title = await ctx.loops.sessionTitle(loop, rest.project);
    }
    // T7.4: an agent only requests — a human starts it from the queue.
    if (req.policy?.decision === "approve") {
      const ack = await api.requestAgentAction("session.create", null, body, req.policy.actor);
      return reply.code(ack.approvalId ? 202 : 422).send(ack);
    }
    try {
      await catalogRootFor(body.project);
      const { attachmentIds, ...spec } = body;
      // Bildfähigkeit je Modell: die Engine meldet sie (PR #2047). Ein blindes Modell bekommt kein Bild.
      if (attachmentIds?.length) {
        const blind = await blindAblehnung(ctx.deps.faehigkeiten, spec.model);
        if (blind) return reply.code(422).send({ error: blind });
      }
      const attachments = attachmentIds?.length ? await resolveAttachments(attachmentIds) : undefined;
      const record = await api.create({ ...spec, ...(attachments ? { attachments } : {}) }, callerLabel(req) ?? undefined, { allowSecrets: allowsSecrets(req) });
      if (attachmentIds?.length) await bindAttachments(attachmentIds, record.id);
      return reply.code(201).send({ ...record, hostId });
    } catch (err) {
      if (isSecretHeld(err)) return sendHold(reply, err);
      return reply.code(422).send({
        error: err instanceof Error ? err.message : "session creation failed",
      });
    }
  });

  // ADR-0057: Arbeitsort vor dem Start prüfen (read-only) — Pfad nur innerhalb der projectRoots.
  app.get("/api/workspace/preview", async (req, reply) => {
    const { project } = req.query as { project?: string };
    if (!project) return reply.code(400).send({ error: "project fehlt" });
    if (!(await isProjectPathAllowed(project, projectRoots))) {
      return reply.code(422).send({ error: "project path is outside the configured projectRoots" });
    }
    try {
      return await api.workplacePreview(project);
    } catch (err) {
      return reply.code(422).send({ error: err instanceof Error ? err.message : "Projekt nicht lesbar" });
    }
  });

  app.get("/api/sessions/:id/workplace", async (req, reply) => {
    const { id } = req.params as { id: string };
    const status = await api.workplaceStatus(id);
    return status ?? reply.code(404).send({ error: "unknown session" });
  });

  app.get("/api/sessions/:id/events", async (req, reply) => {
    const { id } = req.params as { id: string };
    const q = req.query as { afterSeq?: string; limit?: string };
    const afterSeq = Number(q.afterSeq ?? 0);
    const limit = Math.min(Number(q.limit ?? 500), 2000);
    if (!api.get(id)) return reply.code(404).send({ error: "unknown session" });
    return api.tail(id, Number.isFinite(afterSeq) ? afterSeq : 0, limit);
  });

  /** ADR-0084: Token-Bilanz — „erzeugt“ und „verarbeitet“ getrennt, abgeleitet aus
   * dem EventStore. lastSeq bezeichnet das letzte tatsächlich ausgewertete Ereignis. */
  app.get("/api/sessions/:id/tokens", async (req, reply) => {
    const { id } = req.params as { id: string };
    const record = api.get(id);
    if (!record) return reply.code(404).send({ error: "unknown session" });
    return api.tokenTotals(id);
  });

  /**
   * Plan Punkt 3: Quellen zu einer Antwort — reine Auswertung des gespeicherten Verlaufs, deshalb
   * rückwirkend auch für ältere Gespräche. Läuft nur auf Nachfrage der Fläche (`von`/`bis` sind die
   * Ereignisfolgen um die Antwort); die Liste nennt **erkannte** Quellen, nicht alle.
   */
  app.get("/api/sessions/:id/sources", async (req, reply) => {
    const { id } = req.params as { id: string };
    const sitzung = api.get(id);
    if (!sitzung) return reply.code(404).send({ error: "unknown session" });
    const frageno = req.query as { von?: string; bis?: string };
    const von = Number.parseInt(frageno.von ?? "0", 10);
    const bis = Number.parseInt(frageno.bis ?? "", 10);
    const ereignisse = await api.tail(id, Number.isFinite(von) ? von : 0, QUELLEN_SCHRITTE);
    const imFenster = Number.isFinite(bis) ? ereignisse.filter((e) => e.seq <= bis) : ereignisse;
    return quellenAusSchritten(
      imFenster.map((e) => ({ type: e.type, payload: e.payload as Record<string, unknown> })),
      projectRoots,
      sitzung.project,
    );
  });

  /**
   * Plan Schritt 9: eine Zusatzanfrage, wenn eine Antwort keine Weiterfragen nennt. Sie läuft nur auf
   * Nachfrage der Fläche, nur bei ruhender Sitzung (Vorrang für Menschenzüge) und höchstens einmal je
   * Antwort. Ohne konfiguriertes Hilfsmodell ist die Antwort schlicht unvollständig — nichts versagt.
   */
  app.post("/api/sessions/:id/followups", async (req, reply) => {
    const { id } = req.params as { id: string };
    const sitzung = api.get(id);
    if (!sitzung) return reply.code(404).send({ error: "unknown session" });
    if (!sitzungRuht(sitzung.status)) return { folgefragen: [], grund: "sitzung-beschaeftigt" };
    const holen = ctx.deps.folgefragen;
    if (!holen) return { folgefragen: [], grund: "kein-hilfsmodell" };
    const paar = letzteFrageUndAntwort(await api.tail(id, 0, QUELLEN_SCHRITTE));
    if (!paar) return { folgefragen: [], grund: "keine-abgeschlossene-antwort" };
    const schluessel = `${id}:${paar.antwortFolge}`;
    const gemerkt = folgefragenMerker.get(schluessel);
    if (gemerkt) return { folgefragen: gemerkt, grund: null };
    const texte = await holen(paar.frage, paar.antwort);
    if (folgefragenMerker.size > 200) folgefragenMerker.clear();
    folgefragenMerker.set(schluessel, texte);
    return { folgefragen: texte, grund: texte.length ? null : "modell-nannte-nichts" };
  });

  app.get("/api/sessions/:id/diff", async (req, reply) => {
    // T1.6-4/T1.6-5: session.project already passed the containment check
    // at session-creation time — no client-supplied path here, so no
    // second isProjectPathAllowed() call is needed (unlike /api/skills or
    // /api/prompt-enhance, which take project fresh from the request body).
    // T2.2: diff the session's real live workdir (the T2.1 worktree when
    // isolation succeeded) against its real base_sha, not always the raw
    // project path against HEAD.
    const { id } = req.params as { id: string };
    const session = api.get(id);
    if (!session) return reply.code(404).send({ error: "unknown session" });
    const workdir = api.workdirOf(id) ?? session.project;
    // ADR-0057: bei direktem Arbeitsort ist die Start-HEAD die Basis, bestehende Dirty-Pfade werden gekennzeichnet.
    const baseline = session.workspaceBaseline;
    const diff = await sessionDiff.diff(workdir, session.worktreeSha ?? baseline?.head ?? null);
    // EPIC-P117 T117.12: die HEAD des Arbeitsorts — der Stand, den eine Zweitmeinung dieses Diffs nennt (ADR-0155 §1); ohne Commit null.
    const headSha = (await sessionDiff.headSha?.(workdir).catch(() => null)) ?? null;
    return baseline
      ? { ...diff, headSha, baseline: { dirtyAtStart: baseline.dirty, dirtyTruncated: baseline.dirtyTruncated, headAtStart: baseline.head, branchAtStart: baseline.branch } }
      : { ...diff, headSha };
  });

  app.get("/api/sessions/:id/diff/hunk", async (req, reply) => {
    // T2.2 expand-on-tap: re-fetch one file's hunks in full after the main
    // /diff response collapsed them under K3. Same trust boundary as
    // /diff above (session.project/workdir are already vetted; `path` is
    // only ever passed to `execFile` with an argument array, never a
    // shell, so it cannot inject a command — it can only ask git about a
    // path that doesn't exist, which git reports as an empty result).
    // AC-P2-1: `commit` expandiert einen Hunk aus einem Commit-Abschnitt
    // gegen genau diesen Commit. Nur Format-Prüfung, keine
    // Bereichs-Mitgliedschaft: Der Token-Inhaber darf den gesamten
    // Worktree des Projekts ohnehin über /api/code/file lesen — ein
    // beliebiges sha^..sha im selben Repo legt nichts offen, was dieser
    // Pficht nicht schon freigibt (BUG-0013-Lektion: nie interpolieren,
    // hier reine Argument-Übergabe an execFile).
    const { id } = req.params as { id: string };
    const q = req.query as { path?: string; commit?: string };
    if (!q.path || q.path.includes("..")) return reply.code(400).send({ error: "invalid path" });
    if (q.commit !== undefined && !/^[0-9a-f]{6,40}$/.test(q.commit)) {
      return reply.code(422).send({ error: "commit muss ein SHA (6–40 Hex-Zeichen) sein" });
    }
    const session = api.get(id);
    if (!session) return reply.code(404).send({ error: "unknown session" });
    const workdir = api.workdirOf(id) ?? session.project;
    const hunks = await sessionDiff.fileHunks(workdir, q.path, session.worktreeSha, q.commit);
    return { path: q.path, hunks };
  });

  app.get("/api/sessions/:id/blobs/:hash", async (req, reply) => {
    const { id, hash } = req.params as { id: string; hash: string };
    if (!/^[a-f0-9]{64}$/.test(hash)) return reply.code(400).send({ error: "invalid hash" });
    try {
      const buf = await api.readBlob(id, hash);
      return reply.type("application/octet-stream").send(buf);
    } catch {
      return reply.code(404).send({ error: "unknown blob" });
    }
  });

  registerSessionSteerRoutes(app, api, ctx, pcLive, resolveAttachments, bindAttachments);
  registerSessionMutateRoutes(app, api, ctx, projectPolicy.drafts);
}
