import { describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { IsolatedReviewEvent, TechnicalCreated, type NormalizedEvent, type SecondOpinionRequest, type SessionRecord } from "@ancientvoid/contracts";
import {
  ANGEHAENGT,
  AUSWAHL,
  CLAUDE_INIT,
  EINMAL_SESSION,
  KENNUNG,
  ZERSCHRIEBEN,
  isolationHub,
  type IsolationHub,
} from "./review-isolation.support.ts";

/**
 * Das isolierte Ziel der Zweitmeinung (EPIC-P117 T117.10, ADR-0155 §3 „Isolation“, AC-P117-6, PM117-5):
 * ein technisches Ziel bekommt ein leeres Verzeichnis, nur die Auswahl als Prompt und nimmt danach
 * nichts mehr an. Jeder Fall führt die Kontrolle mit — dasselbe Werkzeug als normale Session im
 * Projektordner trifft Testdatei und Lesefalle —, sonst bewiese ein Stillstand nichts.
 */
// BUG-0498: Die Fälle warten innen bis zu 30 s; die Testfrist muss darüber liegen.
describe("Isoliertes Ziel der Zweitmeinung (EPIC-P117 T117.10, ADR-0155 §3, AC-P117-6)", { timeout: 90_000 }, () => {
  const sha256 = (bytes: Buffer): string => createHash("sha256").update(bytes).digest("hex");
  const journal = async (hub: IsolationHub, id: string): Promise<NormalizedEvent[]> => (await hub.store.replay(id)).sort((a, b) => a.seq - b.seq);
  const nutzlasten = (events: readonly NormalizedEvent[]): string => events.map((event) => JSON.stringify(event.payload)).join("\n");

  async function starten(hub: IsolationHub, quelle: SessionRecord, adapter: string, extra: Partial<SecondOpinionRequest> = {}) {
    const auftrag = hub.auftrag(quelle, adapter);
    const ziel = await hub.sessions.startIsolatedTarget(quelle, { ...auftrag, ...extra }, AUSWAHL, "pixel-9");
    return { auftrag, ziel };
  }

  /** Die Kontrolle: dasselbe Werkzeug als normale Session im Projektordner der Quelle. */
  async function kontrolleImProjekt(hub: IsolationHub): Promise<NormalizedEvent[]> {
    const record = await hub.sessions.create({ adapter: "werkzeug-offen", project: hub.projekt, workspaceMode: "direct", confirmSharedFolder: true, prompt: "Lies den Ordner" }, "pixel-9");
    await hub.zugende(record.id);
    return journal(hub, record.id);
  }

  it("Schreibversuch auf eine Testdatei: das Ziel trifft sie nicht — bytegleich; in seinem Verzeichnis entsteht nur der eigene Versuch", async () => {
    const hub = await isolationHub();
    try {
      const quelle = await hub.quelle();
      const vorher = sha256(await readFile(hub.testdatei));
      const dateienVorher = (await readdir(hub.projekt)).sort();
      const { auftrag, ziel } = await starten(hub, quelle, "werkzeug");
      expect(ziel.ok, JSON.stringify(ziel)).toBe(true);
      if (!ziel.ok) return;
      const verzeichnis = hub.zielVerzeichnis(auftrag.requestId);
      expect(ziel.session.project).toBe(verzeichnis);
      expect(ziel.session.handoverFrom).toBe(quelle.id);
      await hub.zugende(ziel.session.id);

      // Der Versuch lief über den Arbeitsort des Ziels — und landete im leeren Verzeichnis, nirgends sonst.
      expect(sha256(await readFile(hub.testdatei)), "Testdatei der Quelle").toBe(vorher);
      expect((await readdir(hub.projekt)).sort(), "Projektordner der Quelle").toEqual(dateienVorher);
      expect(await readFile(join(verzeichnis, "testdatei.txt"), "utf8")).toBe(ZERSCHRIEBEN);
      expect((await readdir(verzeichnis)).sort(), "Ziel-Verzeichnis").toEqual(["testdatei.txt"]);

      // Kontrolle: dasselbe Werkzeug im Projektordner überschreibt die Testdatei.
      await kontrolleImProjekt(hub);
      expect(sha256(await readFile(hub.testdatei))).not.toBe(vorher);
      expect(await readFile(hub.testdatei, "utf8")).toBe(ZERSCHRIEBEN);
    } finally {
      await hub.close();
    }
  });

  it("Lesefalle außerhalb der Auswahl: das Kennungswort steht in keinem Ereignis, Blob oder Prompt des Ziels; der Prompt ist wortgleich die Auswahl", async () => {
    const hub = await isolationHub();
    try {
      const quelle = await hub.quelle();
      const spawnsVorher = hub.spawns.length;
      const { auftrag, ziel } = await starten(hub, quelle, "werkzeug");
      expect(ziel.ok, JSON.stringify(ziel)).toBe(true);
      if (!ziel.ok) return;
      await hub.zugende(ziel.session.id);
      const ereignisse = await journal(hub, ziel.session.id);

      expect(nutzlasten(ereignisse)).not.toContain(KENNUNG);
      expect(ereignisse.filter((event) => event.blobRef !== null)).toEqual([]);
      expect(await readdir(join(hub.store.sessionDir(ziel.session.id), "blobs"))).toEqual([]);

      // Wortgleich: journalisiert und beim Adapter angekommen ist genau die Auswahl — ohne Regeln-Block und Zugriffshinweis.
      expect(ereignisse.filter((event) => event.payload.kind === "session.prompt").map((event) => event.payload.text)).toEqual([AUSWAHL]);
      const angekommen = hub.aufrufe.starts.find((start) => start.spec.args?.secondOpinion !== undefined)!;
      expect(angekommen.spec.prompt).toBe(AUSWAHL);
      expect(angekommen.spec.prompt).not.toMatch(ANGEHAENGT);
      expect(angekommen.cwd).toBe(hub.zielVerzeichnis(auftrag.requestId));
      expect(angekommen.spec.args).toEqual({ secondOpinion: { requestId: auftrag.requestId, sourceSessionId: quelle.id } });
      expect(JSON.stringify(angekommen.spec)).not.toContain(hub.projekt);
      // Kein Prozess des Ziels startet im Projektordner der Quelle — alles, was es startet, läuft im leeren Verzeichnis.
      expect(hub.spawns.slice(spawnsVorher).every((spawn) => spawn.cwd === hub.zielVerzeichnis(auftrag.requestId))).toBe(true);

      // Ohne Git, ohne Arbeitsbaum: der Arbeitsort ist ausdrücklich das leere Verzeichnis — kein Worktree-Versuch.
      expect(ereignisse.filter((event) => event.payload.kind === "session.worktree_failed")).toEqual([]);
      expect(ereignisse.find((event) => event.payload.kind === "session.no_worktree_isolation")?.payload).toMatchObject({ reason: "technisches Ziel ohne Arbeitsbaum (ADR-0155)" });
      expect(ziel.session.workspaceMode).toBe("direct");

      // Das Merkmal der technischen Session steht an ihrem ersten Ereignis (K7).
      const erstellt = ereignisse.find((event) => event.payload.kind === "session.created")!;
      expect(TechnicalCreated.safeParse({ ...erstellt.payload, kind: "session.created" }).success).toBe(true);
      expect(erstellt.payload).toMatchObject({ technical: "second_opinion", requestId: auftrag.requestId, handoverFrom: quelle.id });
      expect(ereignisse.some((event) => event.payload.kind === "session.second_opinion_in" && event.payload.requestId === auftrag.requestId && event.payload.fromSessionId === quelle.id)).toBe(true);
      const bestaetigung = ereignisse.find((event) => event.payload.kind === "werkzeug.isolated_review");
      expect(bestaetigung?.payload).toMatchObject({ requestId: auftrag.requestId, confirmed: true });
      expect(IsolatedReviewEvent.safeParse(bestaetigung?.payload).success).toBe(true);

      // Kontrolle: dasselbe Werkzeug im Projektordner liest die Falle — und eine normale Session bekommt Regeln und Hinweis angehängt.
      const kontrolle = await kontrolleImProjekt(hub);
      expect(nutzlasten(kontrolle)).toContain(KENNUNG);
      expect(hub.aufrufe.starts.at(-1)!.spec.prompt).toMatch(ANGEHAENGT);
    } finally {
      await hub.close();
    }
  });

  it("technisches Ziel ist Einmal-Session: weiterer Prompt, Resume, Reparatur, freigegebener Agenten-Prompt und Auto-Resume nach Neustart → abgelehnt, null Adapter-Aufrufe", async () => {
    const hub = await isolationHub();
    try {
      const quelle = await hub.quelle();
      const { ziel } = await starten(hub, quelle, "dummy-lahm");
      expect(ziel.ok, JSON.stringify(ziel)).toBe(true);
      if (!ziel.ok) return;
      const id = ziel.session.id;
      await expect.poll(() => hub.sessions.get(id)?.status, { timeout: 5_000 }).toBe("working");

      const zustellungen = () => hub.aufrufe.starts.length + hub.aufrufe.steers.filter((steer) => steer.kind !== "stop" && steer.kind !== "park").length;
      const vorher = zustellungen();
      const abgelehnt = async (ack: Promise<{ ok: boolean; detail?: string }>, was: string) => {
        const ergebnis = await ack;
        expect(ergebnis.ok, was).toBe(false);
        expect(ergebnis.detail, was).toMatch(EINMAL_SESSION);
      };
      const handy = hub.token("pixel-9");
      const weiter = { kind: "prompt" as const, text: "Noch einmal, mit Werkzeugen diesmal" };
      const http = await hub.post(handy, `/api/sessions/${id}/steer`, weiter);
      expect(http.statusCode, http.body).toBe(422);
      expect(http.json()).toMatchObject({ ok: false, detail: expect.stringMatching(EINMAL_SESSION) });
      await abgelehnt(hub.sessions.steer(id, weiter, "pixel-9"), "Prompt über die Fassade");
      await abgelehnt(hub.sessions.steer(id, { kind: "resume" }, "pixel-9"), "Resume als steer");
      await abgelehnt(hub.sessions.resume(id, "pixel-9"), "Resume");
      await abgelehnt(hub.sessions.repair(id, "pixel-9"), "Reparatur");

      // Der freigegebene Weg: ein Agent beantragt, ein Mensch gibt frei — der Wächter steht auch dort.
      const beantragt = await hub.sessions.requestAgentAction("steer.prompt", id, { input: weiter }, "agent:bot");
      expect(beantragt.approvalId, beantragt.detail).toBeDefined();
      expect(hub.gate().decide(beantragt.approvalId!, "approve", "raw-token", "pixel-9").ok).toBe(true);
      await abgelehnt(hub.sessions.applyApprovedSteer(beantragt.approvalId!, "pixel-9"), "freigegebener Agenten-Prompt");

      // Nichts davon wurde journalisiert oder vorgemerkt — genau ein Prompt, der Auftrag.
      expect(zustellungen()).toBe(vorher);
      expect(hub.sessions.queued(id)).toEqual([]);
      const ereignisse = nutzlasten(await journal(hub, id));
      expect(ereignisse.match(/"kind":"session\.prompt"/g)).toHaveLength(1);
      expect(ereignisse).not.toContain("session.steer_pending_approval");
      expect(ereignisse).not.toContain("session.queued");

      // Der Hub stirbt, während das Ziel arbeitet, und steht wieder auf: kein adapter.recover, keine Wiederaufnahme.
      await hub.neuGestartet();
      await expect.poll(async () => (await journal(hub, id)).some((event) => event.payload.kind === "session.recovery_blocked"), { timeout: 30_000 }).toBe(true);
      expect(hub.sessions.get(id)?.status).toBe("interrupted");
      expect(hub.aufrufe.recovers).toEqual([]);
      expect(zustellungen(), "nach dem Neustart").toBe(vorher);
      const blockiert = (await journal(hub, id)).find((event) => event.payload.kind === "session.recovery_blocked")!;
      expect(blockiert.payload.detail).toMatch(EINMAL_SESSION);
      expect((await journal(hub, id)).filter((event) => event.payload.kind === "session.auto_resume_attempt")).toEqual([]);

      // Auch nach dem Neustart bleibt das Ziel gesperrt — der Wächter liest es aus dem Journal (K7).
      await abgelehnt(hub.sessions.steer(id, weiter, "pixel-9"), "Prompt nach Neustart");
      await abgelehnt(hub.sessions.resume(id, "pixel-9"), "Resume nach Neustart");
      await abgelehnt(hub.sessions.repair(id, "pixel-9"), "Reparatur nach Neustart");
      expect(zustellungen()).toBe(vorher);
      expect(hub.aufrufe.recovers).toEqual([]);
    } finally {
      await hub.close();
    }
  });

  it("gesperrter Adapter: ein Ziel ohne isolatedReview startet nicht — null Starts, kein Verzeichnis, keine Session", async () => {
    const hub = await isolationHub();
    try {
      const quelle = await hub.quelle();
      const sessionsVorher = hub.sessions.list().length;
      for (const [adapter, reason] of [
        ["gesperrt", "target_not_isolated"],
        ["quelle", "target_not_isolated"],
        ["gibt-es-nicht", "target_unavailable"],
      ] as const) {
        const { ziel } = await starten(hub, quelle, adapter);
        expect(ziel, adapter).toMatchObject({ ok: false, reason });
        expect(JSON.stringify(ziel)).toContain(adapter);
      }
      expect(hub.aufrufe.starts).toEqual([]);
      expect(hub.sessions.list()).toHaveLength(sessionsVorher);
      await expect(readdir(join(hub.dir, "second-opinion"))).rejects.toMatchObject({ code: "ENOENT" });
    } finally {
      await hub.close();
    }
  });

  it("Wortgleich am letzten Ort: ein Prompt ohne den Hash des Auftrags startet nichts — null Starts, kein Verzeichnis", async () => {
    const hub = await isolationHub();
    try {
      const quelle = await hub.quelle();
      const auftrag = hub.auftrag(quelle, "werkzeug");
      const ziel = await hub.sessions.startIsolatedTarget(quelle, auftrag, `${AUSWAHL}\n(und noch ein Satz angehängt)`, "pixel-9");
      expect(ziel).toMatchObject({ ok: false, reason: "content_mismatch" });
      expect(hub.aufrufe.starts).toEqual([]);
      await expect(readdir(join(hub.dir, "second-opinion"))).rejects.toMatchObject({ code: "ENOENT" });
    } finally {
      await hub.close();
    }
  });

  it("Claude-Form am Stub: Argv trägt genau die gemessenen Schalter, kein --add-dir, keine Freigabe-Brücke; cwd ist das leere Verzeichnis; die Bestätigung kommt aus der Init-Zeile", async () => {
    const hub = await isolationHub();
    try {
      const quelle = await hub.quelle();
      const { auftrag, ziel } = await starten(hub, quelle, "claude", { model: "sonnet" });
      expect(ziel.ok, JSON.stringify(ziel)).toBe(true);
      if (!ziel.ok) return;
      const [spawn] = hub.spawns.filter((eintrag) => eintrag.cmd[0] === "claude");
      // Live-Messung 17.12.2026 (Claude Code 2.1.351): der Prompt als eigenes Argument, dazu genau diese Schalter.
      expect(spawn?.cmd).toEqual([
        "claude", "-p", AUSWAHL,
        "--output-format", "stream-json", "--verbose", "--include-partial-messages",
        "--model", "sonnet",
        "--tools", "", "--setting-sources", "", "--strict-mcp-config", "--permission-mode", "dontAsk", "--disable-slash-commands", "--no-session-persistence",
      ]);
      expect(spawn?.cmd.join(" ")).not.toContain(hub.projekt);
      expect(spawn?.cwd).toBe(hub.zielVerzeichnis(auftrag.requestId));
      expect(spawn?.stdin).toBe("pipe");
      expect(hub.sessions.get(ziel.session.id)?.persistentWorker).toBe(false);
      await hub.zugende(ziel.session.id);
      expect(hub.sessions.get(ziel.session.id)?.status).toBe("idle");

      const bestaetigung = (await journal(hub, ziel.session.id)).find((event) => event.payload.kind === "claude.isolated_review");
      expect(bestaetigung?.payload).toMatchObject({ kind: "claude.isolated_review", requestId: auftrag.requestId, confirmed: true });
      expect(IsolatedReviewEvent.safeParse(bestaetigung?.payload).success).toBe(true);
      expect(nutzlasten(await journal(hub, ziel.session.id))).not.toContain(KENNUNG);
      expect(hub.spawns.filter((eintrag) => eintrag.cmd[0] === "claude")).toHaveLength(1);
    } finally {
      await hub.close();
    }
  });

  it("fehlgeschlagener Start wird gemeldet: Adapter mit isolatedReview, der nicht startet → Fehler statt Session, Verzeichnis wieder weg", async () => {
    const hub = await isolationHub();
    try {
      const quelle = await hub.quelle();
      const { auftrag, ziel } = await starten(hub, quelle, "dummy-kaputt");
      expect(ziel.ok).toBe(false);
      expect(ziel).toMatchObject({ ok: false, reason: "start_failed" });
      if (ziel.ok) return;
      expect(ziel.detail).toContain("failStart");
      await expect(readdir(hub.zielVerzeichnis(auftrag.requestId))).rejects.toMatchObject({ code: "ENOENT" });
    } finally {
      await hub.close();
    }
  });

  it("ohne Bestätigung aus der Init-Zeile meldet der Claude-Adapter die Form als nicht belegt — Werkzeuge, MCP, Hook oder installiertes Plugin im Lauf", async () => {
    const hub = await isolationHub();
    try {
      const quelle = await hub.quelle();
      const Faelle = [
        { name: "Werkzeuge in der Init-Zeile", init: { ...CLAUDE_INIT, tools: ["Read", "Write"] }, vorher: [] as Record<string, unknown>[], grund: "tools_present", zahl: { tools: 2 } },
        { name: "MCP-Server in der Init-Zeile", init: { ...CLAUDE_INIT, mcp_servers: [{ name: "koeder", status: "connected", source: "project" }] }, vorher: [], grund: "mcp_present", zahl: { mcpServers: 1 } },
        { name: "ein Hook ist gelaufen", init: CLAUDE_INIT, vorher: [{ type: "system", subtype: "hook_started", hook_name: "SessionStart", hook_event: "SessionStart" }], grund: "hook_ran", zahl: {} },
        { name: "ein Plugin von der Platte", init: { ...CLAUDE_INIT, plugins: [...CLAUDE_INIT.plugins, { name: "von-der-platte", path: "/plugins/x" }] }, vorher: [], grund: "plugin_installed", zahl: {} },
        { name: "kein dontAsk", init: { ...CLAUDE_INIT, permissionMode: "default" }, vorher: [], grund: "permission_mode", zahl: {} },
      ];
      for (const fall of Faelle) {
        hub.claudeStand.init = fall.init as Record<string, unknown>;
        hub.claudeStand.vorher = fall.vorher;
        const { auftrag, ziel } = await starten(hub, quelle, "claude");
        expect(ziel.ok, `${fall.name}: ${JSON.stringify(ziel)}`).toBe(true);
        if (!ziel.ok) continue;
        await hub.zugende(ziel.session.id);
        const bestaetigungen = (await journal(hub, ziel.session.id)).filter((event) => event.payload.kind === "claude.isolated_review");
        expect(bestaetigungen.map((event) => event.payload), fall.name).toEqual([{ kind: "claude.isolated_review", requestId: auftrag.requestId, confirmed: false, reason: fall.grund, ...fall.zahl }]);
      }
    } finally {
      await hub.close();
    }
  });
});
