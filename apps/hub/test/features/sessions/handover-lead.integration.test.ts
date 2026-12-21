import { describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { createHubApp } from "../../../src/composition/app.ts";
import { TokenService } from "../../../src/features/identity/infrastructure/tokens.ts";
import { HubDatabase } from "../../../src/composition/db.ts";
import { hubAppDeps } from "../../support/hub-app-deps.ts";
import { HubCrash, POINTS, REQUEST_A, REQUEST_B, leadRig, type LeadRig } from "./handover-lead.integration.support.ts";

/**
 * EPIC-P117 T117.14 (ADR-0155 §4): der Führungswechsel mit exklusiver Schreibberechtigung — fünf
 * Schritte, Unterbrechung vor und nach jedem dauerhaften Schritt, ein zweites Gerät nebenher.
 */
const NEU = { kind: "new", adapter: "hell", model: null } as const;
const leadKinds = (kinds: string[]) => kinds.filter((kind) => kind.startsWith("session.lead_"));
const to = (outcome: unknown) => (outcome as { to: string }).to;

/** Ein echter Hub auf dem Gerüst; `post` übergibt wie die PWA an die Route, `wer` ist das Gerät. */
async function hub(t: LeadRig) {
  const tokens = new TokenService(t.db());
  const app: FastifyInstance = await createHubApp(hubAppDeps({ db: t.db(), session: t.sessions(), tokens, registry: t.registry, auth: { tokens, enforceTailnetIdentity: false } }));
  const post = (id: string, payload: Record<string, unknown>, who: string) =>
    app.inject({ method: "POST", url: `/api/sessions/${id}/handover`, headers: { authorization: `Bearer ${who}` }, payload });
  return { app, post, phone: tokens.issue("pixel").token, tablet: tokens.issue("tablet").token };
}

async function crashed(promise: Promise<unknown>): Promise<void> {
  await promise.catch((err: unknown) => {
    if (!(err instanceof HubCrash)) throw err;
  });
}

describe("Führungswechsel — fünf Schritte, genau ein Schreiber (EPIC-P117 T117.14)", () => {
  it("1 Ablauf: die Schritte stehen in der Reihenfolge der Ereignisse — am Ende führt genau das Ziel, die Quelle lehnt Prompts ab, die Sperre des Ordners liegt beim Ziel", async () => {
    const t = await leadRig({ git: true });
    try {
      const a = await t.quiet();
      const b = to(await t.lead(a, { kind: "new", adapter: "hell", model: "m1" }));
      const order = (await t.kinds(a)).filter((kind) => kind.startsWith("session.lead_") || kind === "session.stopped");
      expect(order).toEqual(["session.lead_moving", "session.stopped", "session.lead_moved"]);
      expect((await t.kinds(b)).filter((kind) => kind.startsWith("session.lead_") || ["session.created", "session.prompt", "session.started"].includes(kind))).toEqual([
        "session.created", "session.lead_moving", "session.prompt", "session.started", "session.lead_arrived",
      ]);
      expect(t.sessions().get(a)).toMatchObject({ status: "stopped" });
      expect(t.sessions().get(b)).toMatchObject({ status: "working", handoverFrom: a, model: "m1" });
      expect(await t.prompt(a)).toMatchObject({ ok: false, detail: expect.stringMatching(/abgegeben/) });
      expect((await t.prompt(b, "und los")).ok).toBe(true);
      expect(await t.sessions().workplaceStatus(a)).toMatchObject({ leaseGeneration: null });
      expect((await t.sessions().workplaceStatus(b))?.leaseGeneration).not.toBeNull();
      expect([t.starts(a), t.starts(b)]).toEqual([1, 1]);
    } finally {
      await t.done();
    }
  });

  /** Die Crash-Tabelle (ADR-0155) je Unterbrechungsstelle: was nach dem Neustart ausgeglichen ist. */
  const ROWS: Record<string, { failed?: string; archived?: boolean; arrived?: boolean; untouched?: boolean }> = {
    "moving|before": { untouched: true },
    "moving|after": { failed: "hub_restart_before_target" },
    "target|before": { failed: "hub_restart_before_target" },
    "target|after": { failed: "hub_restart_before_launch", archived: true },
    "disarmed|before": { failed: "hub_restart_before_launch", archived: true },
    "disarmed|after": { failed: "hub_restart_before_launch", archived: true },
    "booked|before": { failed: "hub_restart_before_launch", archived: true },
    "booked|after": { failed: "hub_restart_before_launch", archived: true },
    "launching|before": { failed: "hub_restart_before_launch", archived: true },
    "launching|after": { failed: "hub_restart_during_launch", archived: true },
    "launched|before": { failed: "hub_restart_during_launch", archived: true },
    "launched|after": { arrived: true },
    "arrived|before": { arrived: true },
    "arrived|after": { arrived: true },
  };

  it("2 Unterbrechung vor und nach jedem dauerhaften Schritt: nach dem Neustart gilt die Crash-Tabelle, kein automatischer Start, höchstens ein Schreiber", async () => {
    for (const { step, phase } of POINTS) {
      const at = `${step}|${phase}`;
      let target = "";
      const t = await leadRig({ crashAt: { step, phase }, beforeCrash: async (id) => { target = id; } });
      try {
        const a = await t.quiet();
        await crashed(t.lead(a, NEU));
        const starts = [t.starts(a), t.starts(target)];
        await t.restart();
        const row = ROWS[at]!;
        const source = await t.events(a);
        // AC-P117-4: der Neustart startet nichts noch einmal — an keiner Stelle.
        expect([t.starts(a), t.starts(target)], `${at} Starts`).toEqual(starts);
        if (row.untouched) expect(leadKinds(await t.kinds(a)), at).toEqual([]);
        if (row.failed) expect(t.last(source, "session.lead_move_failed")?.payload, at).toMatchObject({ requestId: REQUEST_A, reason: row.failed });
        if (row.arrived) {
          expect(leadKinds(await t.kinds(a)), at).toEqual(["session.lead_moving", "session.lead_moved"]);
          expect(t.last(await t.events(target), "session.lead_arrived")?.payload, at).toMatchObject({ requestId: REQUEST_A, from: a });
        } else if (target) {
          expect(t.last(await t.events(target), "session.lead_arrived"), at).toBeUndefined();
          expect(t.sessions().get(target)!.archived, at).toBe(row.archived ?? false);
        } else if (!row.untouched) expect(row.failed, at).toBe("hub_restart_before_target"); // kein Ziel entstanden
        // Wer darf Prompts annehmen? Höchstens eine Session — nach dem Ausgleich genau die, die führt.
        const accepts = [(await t.prompt(a)).ok, target ? (await t.prompt(target)).ok : false];
        expect(accepts, at).toEqual(row.arrived ? [false, true] : [true, false]);
      } finally {
        await t.done();
      }
    }
  }, 90_000);

  it("3 Parallel vom zweiten Gerät: während des Wechsels lehnt die Quelle Prompts ab, ein zweiter Wechsel ist 409, das Ziel lehnt vor lead_arrived ab — am Ende hat das Ziel genau einen Start", async () => {
    const t = await leadRig({ holdAt: { step: "target", phase: "after" } });
    const { app, post, phone, tablet } = await hub(t);
    try {
      const a = await t.quiet();
      const lead = { lead: true, requestId: REQUEST_A, adapter: "hell", prompt: "Hier weiterarbeiten" };
      const first = post(a, lead, phone); // nicht warten — der Wechsel hält nach Schritt 2
      await t.hold();
      const b = t.sessions().list().find((record) => record.handoverFrom === a)!.id;
      // Der Prompt an die Quelle wartet in ihrer Kette hinter dem Wechsel — er erreicht den Adapter nie.
      const late = t.prompt(a, "vom zweiten Gerät", "tablet");
      expect((await post(a, { ...lead, requestId: REQUEST_B }, tablet)).statusCode).toBe(409);
      expect((await post(a, { ...lead, prompt: "anderer Inhalt" }, tablet)).statusCode).toBe(409);
      expect(await t.prompt(b, "zu früh", "tablet")).toMatchObject({ ok: false, detail: expect.stringMatching(/wartet auf die Ankunft/) });
      expect(t.starts(b)).toBe(0);
      t.release();
      const res = await first;
      expect(res.statusCode).toBe(200);
      expect(await late).toMatchObject({ ok: false, detail: expect.stringMatching(/abgegeben/) });
      expect(res.json()).toEqual({ requestId: REQUEST_A, from: a, target: { kind: "new", adapter: "hell", model: null }, to: b, state: "arrived" });
      expect(t.starts(b)).toBe(1);
      // Gleiche Auftrags-ID, gleicher Inhalt: der bekannte Stand, kein zweiter Start. Anderer Inhalt: Konflikt.
      expect((await post(a, lead, tablet)).statusCode).toBe(200);
      expect((await post(a, { ...lead, prompt: "anderer Inhalt" }, tablet)).json()).toMatchObject({ error: expect.stringMatching(/anderem Inhalt/) });
      expect(t.starts(b)).toBe(1);
      expect((await t.prompt(b, "und los", "tablet")).ok).toBe(true);
    } finally {
      await app.close();
      await t.done();
    }
  });

  it("4 Sicherer Fehlschlag: Adapter nicht registriert oder Start meldet Fehler — lead_move_failed, die Quelle nimmt wieder Prompts an, das nie gestartete Ziel wird archiviert", async () => {
    const t = await leadRig();
    try {
      const a = await t.quiet();
      await expect(t.lead(a, { kind: "new", adapter: "fehlt", model: null })).rejects.toThrow(/gescheitert/);
      expect(t.sessions().list()).toHaveLength(1);
      expect(leadKinds(await t.kinds(a))).toEqual(["session.lead_moving", "session.lead_move_failed"]);
      expect((await t.prompt(a)).ok).toBe(true);

      const b = await t.quiet();
      await expect(t.lead(b, { kind: "new", adapter: "kaputt", model: null })).rejects.toThrow(/Ziel-Start fehlgeschlagen/);
      const target = t.sessions().list().find((record) => record.handoverFrom === b)!;
      expect(target.archived).toBe(true);
      expect(t.starts(target.id)).toBe(1); // genau ein Versuch, kein zweiter
      expect(leadKinds(await t.kinds(b))).toEqual(["session.lead_moving", "session.lead_moved", "session.lead_move_failed"]);
      expect(t.sessions().get(b)).toMatchObject({ status: "stopped" });
      expect((await t.prompt(b)).ok).toBe(true);
      expect(await t.prompt(target.id)).toMatchObject({ ok: false });
    } finally {
      await t.done();
    }
  });

  it("5 Unklarer Start: das Ziel hat gestartet, der Hub stirbt vor lead_arrived — keine automatische Fortsetzung, lead_arrived wird nachgetragen, die Quelle bleibt abgegeben", async () => {
    let target = "";
    const t = await leadRig({ crashAt: { step: "launched", phase: "after" }, autoResume: true, nativeResume: true, beforeCrash: async (id) => { target = id; } });
    try {
      const a = await t.quiet();
      await crashed(t.lead(a, NEU));
      await t.restart();
      await t.settle();
      expect(t.sessions().get(target)).toMatchObject({ status: "interrupted" });
      expect(t.last(await t.events(target), "session.lead_arrived")?.payload).toMatchObject({ requestId: REQUEST_A, from: a });
      expect(t.starts(target)).toBe(1); // 0 weitere Starts — der Mensch entscheidet (Reparieren/Weiter)
      expect(t.sessions().get(a)).toMatchObject({ status: "stopped" });
      expect((await t.prompt(a)).ok).toBe(false);
      expect((await t.prompt(target)).ok).toBe(true); // Weiter — jetzt als führende Session
      expect(t.starts(target)).toBe(2);
    } finally {
      await t.done();
    }
  });

  it("6 Auto-Resume-Wächter: nach dem Neustart wird ein Ziel ohne lead_arrived nicht fortgesetzt — eine führende Session unter denselben Bedingungen schon", async () => {
    let target = "";
    const t = await leadRig({ crashAt: { step: "launched", phase: "after" }, autoResume: true, nativeResume: true, beforeCrash: async (id) => { target = id; await t.interruptible(id); } });
    try {
      const control = await t.quiet({ prompt: "Kontrolle" });
      await t.interruptible(control);
      const a = await t.quiet();
      await crashed(t.lead(a, NEU));
      // Ohne die Quelle findet der Ausgleich den Wechsel nicht: das Ziel bleibt ohne lead_arrived.
      const raw = new HubDatabase(t.dbFile);
      raw.prepare("DELETE FROM sessions WHERE id = ?").run(a);
      raw.close();
      await t.restart();
      // BUG-0432: auf beide Ergebnisse warten statt auf eine feste Frist — unter Last dauert der Versuch länger als `settle()`.
      await expect.poll(() => t.starts(control), { timeout: 10_000 }).toBe(2); // die automatische Wiederaufnahme ist an und möglich
      await expect
        .poll(async () => t.last(await t.events(target), "session.recovery_blocked")?.payload, { timeout: 10_000 })
        .toMatchObject({ detail: expect.stringMatching(/wechselt gerade/) });
      expect(t.starts(target)).toBe(1);
      expect(t.last(await t.events(target), "session.lead_arrived")).toBeUndefined();
      expect((await t.prompt(target)).ok).toBe(false);
    } finally {
      await t.done();
    }
  });

  it("7 Rückkehr A→B→A: vom Ziel aus mit bestehender Session — A führt wieder mit neuem Übergabetext, die nativen IDs bleiben", async () => {
    const t = await leadRig();
    try {
      const a = await t.quiet();
      const b = to(await t.lead(a, NEU, "Hier weiter"));
      await t.calm(b);
      const nativeA = t.sessions().get(a)!.nativeSessionId;
      const nativeB = t.sessions().get(b)!.nativeSessionId;
      expect(await t.lead(b, { kind: "existing", sessionId: a }, "Und zurück", REQUEST_B)).toMatchObject({ requestId: REQUEST_B, from: b, to: a, state: "arrived" });
      expect(t.lastSpec(a)).toMatchObject({ prompt: "Und zurück", args: { resumeSessionId: nativeA } });
      expect(t.sessions().get(a)).toMatchObject({ status: "working", nativeSessionId: nativeA });
      expect(t.sessions().get(b)).toMatchObject({ status: "stopped", nativeSessionId: nativeB });
      expect(leadKinds(await t.kinds(b))).toEqual(["session.lead_moving", "session.lead_arrived", "session.lead_moving", "session.lead_moved"]);
      expect(leadKinds(await t.kinds(a))).toEqual(["session.lead_moving", "session.lead_moved", "session.lead_moving", "session.lead_arrived"]);
      expect(await t.prompt(b)).toMatchObject({ ok: false, detail: expect.stringMatching(/abgegeben/) });
    } finally {
      await t.done();
    }
  });

  it("8 Rückholung: „Status unklar“ — lead: reclaim lässt die Quelle wieder führen; mit führendem Ziel ist es 409", async () => {
    const t = await leadRig();
    const { app, post, phone } = await hub(t);
    try {
      const a = await t.quiet();
      const b = to(await t.lead(a, NEU));
      await expect(t.reclaim(a)).rejects.toThrow(/führt bereits/);
      expect((await post(a, { lead: "reclaim" }, phone)).statusCode).toBe(409);
      // Das Ziel ist weg: die Quelle zeigt „Status unklar“ und sperrt Prompts.
      await t.calm(b);
      await t.sessions().stop(b);
      await t.sessions().delete(b);
      expect(await t.prompt(a)).toMatchObject({ ok: false, detail: expect.stringMatching(/Status unklar/) });
      const res = await post(a, { lead: "reclaim" }, phone);
      expect(res.statusCode).toBe(200);
      expect(res.json()).toEqual({ from: a, requestId: REQUEST_A, state: "reclaimed" });
      expect(t.last(await t.events(a), "session.lead_reclaimed")?.payload).toMatchObject({ requestId: REQUEST_A });
      expect((await t.prompt(a)).ok).toBe(true);
      expect((await post(a, { lead: "reclaim", prompt: "x" }, phone)).statusCode).toBe(400);
    } finally {
      await app.close();
      await t.done();
    }
  });
});
