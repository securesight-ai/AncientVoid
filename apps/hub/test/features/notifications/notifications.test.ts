import { describe, expect, it, vi } from "vitest";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Adapter, NormalizedEvent } from "@ancientvoid/contracts";
import { basicFeatures } from "@ancientvoid/contracts";
import { providerErrorEvent } from "@ancientvoid/contracts";
import {
  notificationFor,
  notificationHorizonCutoff,
  parseNotificationAction,
  parseNotificationParams,
  projectName,
} from "../../../src/features/notifications/application/api.ts";
import { HubDatabase } from "../../../src/composition/db.ts";
import { EventStore } from "../../../src/features/sessions/infrastructure/eventstore.ts";
import { AdapterRegistry } from "../../../src/composition/adapter-registry.ts";
import { ProcessRunner } from "@ancientvoid/workers";
import { createSessionManager } from "../../../../../apps/hub/test/support/session-manager.ts";

// BUG-0366/BUG-0423: Echte Worker-Läufe mit je bis zu zwei waitFor (je 15 s) — das Test-Budget der Datei
// deckt den Ablauf, sonst reißt das globale 15-s-Limit zuerst und meldet nur „Test timed out“.
vi.setConfig({ testTimeout: 60_000 });

/** One worker per turn; "LIMIT" makes the provider fail with a quota error. */
function provider(): Adapter {
  const turn = async (ctx: Parameters<Adapter["start"]>[1], text: string) => {
    if (text.includes("DOPPELT")) {
      ctx.emit(providerErrorEvent("fake", "Rate limit reached. Retrying after 60 seconds."));
      ctx.emit(providerErrorEvent("fake", "Usage limit reached for 5 hour. Your limit will reset at 2026-09-23 15:00:00"));
      const proc = await ctx.spawnWorker(["sh", "-c", "sleep 0.1; exit 1"]);
      proc.onExit((code) => ctx.emit({ type: "system", summary: `fake: process exited with code ${code}`, payload: { code } }));
      return;
    }
    if (text.includes("SERVER")) {
      ctx.emit(providerErrorEvent("fake", "Unexpected server error. Check server logs for details."));
      const proc = await ctx.spawnWorker(["sh", "-c", "sleep 0.1; exit 1"]);
      proc.onExit((code) => ctx.emit({ type: "system", summary: `fake: process exited with code ${code}`, payload: { code } }));
      return;
    }
    const proc = await ctx.spawnWorker(["sh", "-c", text.includes("LIMIT") ? "sleep 0.1; exit 1" : "sleep 0.1"]);
    if (text.includes("LIMIT")) {
      ctx.emit(providerErrorEvent("fake", "Usage limit reached for 5 hour. Your limit will reset at 2026-09-23 15:00:00"));
      proc.onExit((code) => ctx.emit({ type: "system", summary: `fake: process exited with code ${code}`, payload: { code } }));
    }
  };
  return {
    id: "fake",
    version: "0.0.1",
    capabilities: () => ({ reasoning: false, tools: false, cost: false, steer: true, usage: false, nativeDiscovery: "none", nativeResume: "none", features: basicFeatures({ followUp: true, interrupt: true }) }),
    async start(spec, ctx) {
      await turn(ctx, spec.prompt ?? "");
      return { sessionId: ctx.sessionId };
    },
    async steer(_h, input, ctx) {
      if (input.kind === "prompt") await turn(ctx, input.text);
      return { ok: true };
    },
    async status() {
      return { state: "healthy" };
    },
    async stop() {},
  };
}

async function waitFor(check: () => boolean): Promise<void> {
  // CI-Kernläufe sind unter Last langsamer als lokal; 5 s war zu knapp (PR #640).
  const deadline = Date.now() + 15_000;
  while (!check()) {
    if (Date.now() > deadline) throw new Error("timed out");
    await new Promise((r) => setTimeout(r, 20));
  }
}

describe("notifications feed (ADR-0015)", () => {
  it("records errors, finished turns and approvals once, readable and in order", async () => {
    const dir = await mkdtemp(join(tmpdir(), "ancientvoid-notif-"));
    const db = new HubDatabase(":memory:");
    const registry = new AdapterRegistry();
    registry.register("fake", provider);
    const manager = createSessionManager({
                                         db: db,                                         notificationHelpers: { notificationFor, notificationHorizonCutoff, parseNotificationAction, parseNotificationParams, projectName },
                                         events: new EventStore(dir),
                                         adapters: registry,
                                         workers: new ProcessRunner(),
                                       });
    try {
      await mkdir(join(dir, "tetris"));
      const record = await manager.create({ adapter: "fake", project: join(dir, "tetris"), prompt: "Hallo" });
      await waitFor(() => manager.notifications().items.length >= 1);
      await manager.steer(record.id, { kind: "prompt", text: "LIMIT bitte" });
      await waitFor(() => manager.notifications().items.some((n) => n.level === "error"));
      await new Promise((r) => setTimeout(r, 400));

      const { items, lastId } = manager.notifications();
      const titles = items.map((n) => `${n.level}: ${n.title}`);
      expect(titles).toEqual(["error: tetris · fake: Kontingent erschöpft (5 h)", "success: tetris · Zug fertig"]);
      expect(items[0]?.detail).toContain("2026-09-23 15:00:00");
      expect(items[0]).toMatchObject({ sessionId: record.id, kind: "provider.error" });

      const newer = manager.notifications(items[1]!.id);
      expect(newer.items.map((n) => n.id)).toEqual([items[0]!.id]);
      expect(lastId).toBe(items[0]!.id);

      // EPIC-P61 T61.7 / ADR-0101: messageKey + Params überleben Persistenz (K7);
      // der Catalog-Key ist nach dem Lesen noch da, die Titel-Fallbacks auch.
      expect(items[1]).toMatchObject({
        messageKey: "notification.turn_done",
        params: { project: "tetris" },
        title: "tetris · Zug fertig",
      });
      expect(items[0]!.messageKey).toBeUndefined();
    } finally {
      await manager.shutdown();
      db.close();
      await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    }
  });
});

describe("Fehler benennen erst beim Abbruch (Nutzerfund 2026-11-15)", () => {
  it("zwei Provider-Fehler in einem Lauf werden zu einer Meldung — die letzte mit Worten", async () => {
    const dir = await mkdtemp(join(tmpdir(), "ancientvoid-notif-"));
    const db = new HubDatabase(":memory:");
    const registry = new AdapterRegistry();
    registry.register("fake", provider);
    const manager = createSessionManager({
                                         db: db,                                         notificationHelpers: { notificationFor, notificationHorizonCutoff, parseNotificationAction, parseNotificationParams, projectName },
                                         events: new EventStore(dir),
                                         adapters: registry,
                                         workers: new ProcessRunner(),
                                       });
    try {
      await mkdir(join(dir, "tetris"));
      const record = await manager.create({ adapter: "fake", project: join(dir, "tetris"), prompt: "Hallo" });
      await waitFor(() => manager.notifications().items.length >= 1); // Zug 1 sauber beenden
      await manager.steer(record.id, { kind: "prompt", text: "DOPPELT bitte" });
      await waitFor(() => manager.notifications().items.some((n) => n.level === "error"));
      await new Promise((r) => setTimeout(r, 500));
      const errors = manager.notifications().items.filter((n) => n.level === "error");
      expect(errors).toHaveLength(1);
      expect(errors[0]?.title).toBe("tetris · fake: Kontingent erschöpft (5 h)");
    } finally {
      await manager.shutdown();
      db.close();
      await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    }
  });

  it("ein Serverfehler, der abbricht, benennt die Ursache — ohne zweite Meldung", async () => {
    const dir = await mkdtemp(join(tmpdir(), "ancientvoid-notif-"));
    const db = new HubDatabase(":memory:");
    const registry = new AdapterRegistry();
    registry.register("fake", provider);
    const manager = createSessionManager({
                                         db: db,                                         notificationHelpers: { notificationFor, notificationHorizonCutoff, parseNotificationAction, parseNotificationParams, projectName },
                                         events: new EventStore(dir),
                                         adapters: registry,
                                         workers: new ProcessRunner(),
                                       });
    try {
      await mkdir(join(dir, "tetris"));
      const record = await manager.create({ adapter: "fake", project: join(dir, "tetris"), prompt: "Hallo" });
      await waitFor(() => manager.notifications().items.length >= 1); // Zug 1 sauber beenden
      await manager.steer(record.id, { kind: "prompt", text: "SERVER bitte" });
      await waitFor(() => manager.notifications().items.some((n) => n.level === "error"));
      await new Promise((r) => setTimeout(r, 500));
      const after = manager.notifications().items.filter((n) => n.kind !== "session.turn_end");
      expect(after).toHaveLength(1);
      expect(after[0]).toMatchObject({ level: "error", title: "tetris · fake: Serverfehler beim Provider" });
    } finally {
      await manager.shutdown();
      db.close();
      await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    }
    // BUG-0366: echter Worker-Lauf, zwei waitFor (je bis 15 s) — das Test-Budget deckt den Ablauf.
  });
});

describe("Loop-Benachrichtigungen (EPIC-P19, AC-P19-2)", () => {
  const ev = (payload: Record<string, unknown>) => ({ seq: 1, ts: "t", sessionId: "s", type: "system", summary: "x", payload, blobRef: null }) as never;
  const ctx = { adapter: "loop:securesight-factory", project: "/p/securesight" };

  it("ein Halt für eine Person, eine Störung und eine Eskalation erreichen das Handy", () => {
    expect(notificationFor(ev({ kind: "loop.hold", reason: "Gates dreimal rot" }), ctx)).toEqual({ level: "warning", title: "securesight · Loop wartet auf dich", detail: "Gates dreimal rot", kind: "loop.hold", messageKey: "notification.loop_hold", params: { project: "securesight" } });
    expect(notificationFor(ev({ kind: "loop.broken", reason: "Watchdog ausgefallen" }), ctx)).toMatchObject({ level: "error", title: "securesight · Loop gestört", detail: "Watchdog ausgefallen" });
    expect(notificationFor(ev({ kind: "access.secret_seen", name: "PRIVATE_KEY", path: "/x/secrets.env" }), ctx)?.detail).toBe("Ein privater Schlüssel gehört in eine eigene Datei, nicht in den Chat.");
    expect(notificationFor(ev({ kind: "loop.notify", level: "2", reason: "gates-rot" }), ctx)).toMatchObject({ level: "warning", title: "securesight · Loop gestoppt" });
    expect(notificationFor(ev({ kind: "loop.notify", level: "3", reason: "Exit 3" }), ctx)).toMatchObject({ level: "warning", title: "securesight · Loop eskaliert (Stufe 3)" });
  });

  it("Routinemeldungen (Info, Fortschritt, Wiederherstellung) bleiben im Verlauf", () => {
    for (const kind of ["loop.info", "loop.progress", "loop.state", "loop.recovered", "loop.transcript"]) expect(notificationFor(ev({ kind }), ctx)).toBeNull();
  });

  it("Exit-Fallback greift nur für System-Events — Agent-Text ist nie Prozesswahrheit (BUG-0162)", () => {
    // Live-Fund 14.11.2026: Der Agent dachte über den Regex selbst nach und
    // feuerte so eine „abgebrochen (Code 0)“-Fehler-Notification.
    const ev = (type: string, summary: string) => ({ seq: 1, ts: "t", sessionId: "s", type, summary, payload: {}, blobRef: null }) as never;
    const ctx = { adapter: "opencode", project: "/p/av", recentProviderError: false };
    expect(notificationFor(ev("thinking", "der Adapter sagt process exited with code 0 im Text"), ctx)).toBeNull();
    expect(notificationFor(ev("assistant", "laut log: process exited with code 0"), ctx)).toBeNull();
    // Echte System-Events melden weiterhin einen Absturz.
    expect(notificationFor(ev("system", "opencode: process exited with code 0"), ctx)).toBeNull();
    expect(notificationFor(ev("system", "opencode: process exited with code 3"), ctx)).toMatchObject({ level: "error", kind: "process.exit" });
  });
});

describe("Abbruch und blockierte Hintergrundarbeit (ADR-0015 Nachtrag 2026-11-15)", () => {
  const ev = (payload: Record<string, unknown>, summary = "x") => ({ seq: 1, ts: "t", sessionId: "s", type: "system", summary, payload, blobRef: null }) as never;
  const ctx = { adapter: "acp", project: "/p/galaxy" };

  it("ein mit Fehler abgebrochener Zug wird als Fehler benannt, mit Detail aus dem Register", () => {
    expect(notificationFor(ev({ kind: "session.turn_end", code: 1, reason: "error", detail: "Messlauf (systemd)" }), ctx)).toEqual({
      level: "error",
      title: "galaxy · Zug fehlgeschlagen",
      detail: "Messlauf (systemd)",
      kind: "session.turn_failed",
      messageKey: "notification.turn_failed",
      params: { project: "galaxy" },
    });
    expect(notificationFor(ev({ kind: "session.turn_end", code: 1, reason: "error" }), ctx)?.detail).toContain("Verlauf");
  });

  it("blockierte Wiederherstellung ist eine Fehler-Meldung", () => {
    expect(notificationFor(ev({ kind: "session.recovery_blocked", detail: "Hintergrundarbeit „X“ ist fehlgeschlagen." }), ctx)).toMatchObject({
      level: "error",
      title: "galaxy · Hintergrundarbeit fehlgeschlagen",
      kind: "session.recovery_blocked",
    });
  });

  it("Prozess-Ende und adapter.down bleiben Fehler in Worten — die Entfeinerung übernimmt recordNotifications", () => {
    expect(notificationFor(ev({ kind: "adapter.down", detail: "kein Lebenszeichen" }), ctx)).toMatchObject({ level: "error", title: "galaxy · acp antwortet nicht" });
    expect(notificationFor(ev({ kind: "x", code: 3 }, "acp: process exited with code 3"), ctx)).toMatchObject({ level: "error", title: "galaxy · acp abgebrochen (Code 3)", kind: "process.exit" });
  });
});

// EPIC-P61 T61.7 / ADR-0101: der Hub erzeugt Katalogschlüssel statt Prosadaten —
// title/detail bleiben als deutscher Fallback (Alt-Journal, Alt-Clients).
describe("BUG-0339: Zugende einer Loop-Session ist keine Meldung", () => {
  const ev = (payload: Record<string, unknown>) => ({ seq: 1, ts: "t", sessionId: "s", type: "system", summary: "x", payload, blobRef: null }) as never;
  const loopCtx = { adapter: "loop:ralph-hub", project: "/p/alpha" };
  const agentCtx = { adapter: "cursor", project: "/p/alpha" };

  it("BUG-0339: das Zugende einer Loop-Session wartet auf niemanden — kein „Zug fertig“, Fehler bleiben", () => {
    expect(notificationFor(ev({ kind: "session.turn_end", reason: "end_turn" }), loopCtx)).toBeNull();
    expect(notificationFor(ev({ kind: "session.turn_end", reason: "end_turn" }), agentCtx)).toMatchObject({ level: "success", title: "alpha · Zug fertig" });
    expect(notificationFor(ev({ kind: "session.turn_end", reason: "error", detail: "boom" }), loopCtx)).toMatchObject({ level: "error", title: "alpha · Zug fehlgeschlagen" });
  });
});

describe("BUG-0340: loop.notify nach Status und Stufe, mit Ziel des Laufs und PR", () => {
  const ev = (payload: Record<string, unknown>) => ({ seq: 1, ts: "t", sessionId: "s", type: "system", summary: "x", payload, blobRef: null }) as never;
  const loopCtx = { adapter: "loop:ralph-hub", project: "/p/alpha" };

  it("BUG-0340: Dark gemergt ist ein Ergebnis mit Epic und PR, kein „eskaliert“", () => {
    expect(notificationFor(ev({ kind: "loop.notify", mode: "dark", status: "merged", level: "1", epic: "EPIC-P96", reason: "Dark-Lauf gemergt", prUrl: "https://x/pr/674" }), loopCtx)).toEqual({
      level: "success",
      title: "EPIC-P96 · Loop fertig",
      detail: "Dark-Lauf gemergt · PR: https://x/pr/674",
      kind: "loop.notify",
      messageKey: "notification.loop_done",
      params: { project: "EPIC-P96" },
    });
    expect(notificationFor(ev({ kind: "loop.notify", mode: "dark", status: "shadowed", level: "1", epic: "EPIC-P96", reason: "Shadow" }), loopCtx)).toMatchObject({ level: "success", title: "EPIC-P96 · Loop fertig" });
  });

  it("BUG-0340: ein blockierter oder gescheiterter Dark-Lauf meldet sich nur über loop.hold — nicht doppelt", () => {
    for (const status of ["blocked", "failed", "budget_exhausted"]) {
      expect(notificationFor(ev({ kind: "loop.notify", mode: "dark", status, level: "2", epic: "EPIC-P96", reason: "Gate ci rot" }), loopCtx)).toBeNull();
    }
    expect(notificationFor(ev({ kind: "loop.hold", epic: "EPIC-P96", gate: "ci", reason: "Gate ci: CI rot: verify — „Weiter“ nimmt den Lauf wieder auf", prUrl: "https://x/pr/674" }), loopCtx)).toEqual({
      level: "warning",
      title: "EPIC-P96 · Loop wartet auf dich",
      detail: "Gate ci: CI rot: verify — „Weiter“ nimmt den Lauf wieder auf · PR: https://x/pr/674",
      kind: "loop.hold",
      messageKey: "notification.loop_hold",
      params: { project: "EPIC-P96" },
    });
  });

  it("BUG-0340: nicht-Dark am Menschen-Gate heißt „wartet auf dich“, Stufe 2 „gestoppt“, fremde Stufen bleiben Eskalation", () => {
    expect(notificationFor(ev({ kind: "loop.notify", status: "wartend", level: "1", epic: "EPIC-T1", reason: "Gate grün, Agent-Review grün — wartet auf Abnahme" }), loopCtx)).toMatchObject({ level: "warning", title: "EPIC-T1 · Loop wartet auf dich", messageKey: "notification.loop_hold" });
    expect(notificationFor(ev({ kind: "loop.notify", status: "blocked", level: "2", epic: "EPIC-T1", reason: "Agent-Review blockiert" }), loopCtx)).toMatchObject({ level: "warning", title: "EPIC-T1 · Loop gestoppt", messageKey: "notification.loop_stopped" });
    expect(notificationFor(ev({ kind: "loop.notify", level: "3", reason: "Exit 3" }), loopCtx)).toMatchObject({ level: "warning", title: "alpha · Loop eskaliert (Stufe 3)", messageKey: "notification.loop_escalated" });
  });
});

describe("Nutzerwunsch 02.12.2026: eine Meldung je erledigter Aufgabe", () => {
  const ev = (payload: Record<string, unknown>) => ({ seq: 1, ts: "t", sessionId: "s", type: "system", summary: "x", payload, blobRef: null }) as never;
  const loopCtx = { adapter: "loop:ralph-hub", project: "/p/alpha" };

  it("Nutzerwunsch 02.12.2026: eine Meldung je erledigter Aufgabe mit Text und Stand", () => {
    expect(notificationFor(ev({ kind: "loop.task_done", epic: "EPIC-P96", task: "T96.4", text: "Persistenter Projektzustand", done: 4, total: 17 }), loopCtx)).toEqual({
      level: "success",
      title: "EPIC-P96 · T96.4 erledigt",
      detail: "Persistenter Projektzustand — 4 von 17 Aufgaben",
      kind: "loop.task_done",
      messageKey: "notification.loop_task_done",
      params: { project: "EPIC-P96", task: "T96.4" },
    });
  });
});

describe("EPIC-P61 T61.7: messageKey und Params für determinierte Texte", () => {
  const ev = (payload: Record<string, unknown>, summary = "x") => ({ seq: 1, ts: "t", sessionId: "s", type: "system", summary, payload, blobRef: null }) as never;
  const ctx = { adapter: "acp", project: "/p/galaxy" };

  it("Startfehler: Schlüssel mit Projekt- und Adapter-Param, deutscher Titel bleibt Fallback", () => {
    expect(notificationFor(ev({ kind: "session.start_failed", error: "boom" }), ctx)).toMatchObject({
      messageKey: "notification.start_failed",
      params: { project: "galaxy", adapter: "acp" },
      title: "galaxy · acp: Start fehlgeschlagen",
    });
  });

  it("Prozess-Ende: Code als Param — die Zahl ist Daten, der Satz ist Katalog", () => {
    expect(notificationFor(ev({ kind: "x", code: 3 }, "acp: process exited with code 3"), ctx)).toMatchObject({
      messageKey: "notification.process_exit",
      params: { project: "galaxy", adapter: "acp", code: "3" },
    });
  });

  it("dynamische Provider-Prosa bekommt keinen Schlüssel — sie bleibt Daten", () => {
    expect(notificationFor(ev({ kind: "provider.error", detail: "Rate limit" }, "Usage limit reached"), ctx)?.messageKey).toBeUndefined();
  });
});

/** EPIC-P106 T106.56: die access-Hinworte melden nach Vermittler oder Zugangsdatei — der Fall kam
 * aus `packages/core/test/modules/access/access-notices.test.ts` herüber, wo er ohne die echte
 * Fläche nicht mehr prüfbar war (Kern-Tests dürfen das Hub-Feature nicht importieren). */
describe("Zugangshinweise in Meldungen (EPIC-P97, T106.56)", () => {
  const notice = (payload: Record<string, unknown>) =>
    ({ type: "system", seq: 1, ts: new Date().toISOString(), sessionId: "s1", summary: "x", payload }) as NormalizedEvent;

  it("verlangt mit Vermittler eine sudo-Regel statt eines Passworts (T97.10)", () => {
    const draft = notificationFor(notice({ kind: "access.needed", name: "SUDO_PASSWORD", rule: true, path: "/etc/vermittler/rules.json" }), { project: "/p/alpha", adapter: "rec" });
    expect(draft).toMatchObject({
      level: "warning",
      kind: "access.needed",
      title: "alpha · Zugang fehlt",
      detail: "Nimm den Befehl als sudo-Regel in /etc/vermittler/rules.json auf.",
      messageKey: "notification.access_needed",
      params: { project: "alpha", name: "SUDO_PASSWORD" },
    });
  });

  it("verweist aufs sichere Formular, die Datei nur als Rückweg am Rechner", () => {
    const draft = notificationFor(notice({ kind: "access.needed", name: "SUDO_PASSWORD", path: "/etc/ancientvoid/secrets.env" }), { project: "/p/alpha", adapter: "rec" });
    expect(draft?.detail).toBe("Hinterlege SUDO_PASSWORD im sicheren Formular — am Rechner nur als Rückweg: sudo av-zugang-edit secrets (/etc/ancientvoid/secrets.env).");
  });

  it("erklärt bei gesehenem Geheimnis, dass nur der Name gemeldet wird", () => {
    const draft = notificationFor(notice({ kind: "access.secret_seen", name: "API_TOKEN", path: "/etc/ancientvoid-broker/secrets.env" }), { project: "/p/alpha", adapter: "rec" });
    expect(draft?.detail).toContain("API_TOKEN");
    expect(draft?.detail).toContain("sicheren Formular");
    expect(draft?.detail).not.toContain("Trage API_TOKEN in");
  });

  it("schiebt einen privaten Schlüssel in eine eigene Datei (AC-P97-8)", () => {
    const draft = notificationFor(notice({ kind: "access.secret_seen", name: "PRIVATE_KEY" }), { project: "/p/alpha", adapter: "rec" });
    expect(draft).toMatchObject({ level: "warning", kind: "access.secret_seen", messageKey: "notification.access_secret_seen" });
    expect(draft?.detail).toContain("eigene Datei");
  });
});
