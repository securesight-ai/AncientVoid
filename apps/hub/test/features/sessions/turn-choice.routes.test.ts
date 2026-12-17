/**
 * EPIC-P117 T117.4 / ADR-0155 §2 — die Einmalwahl an der HTTP-Fläche: `model` am Prompt der
 * bestehenden Route `POST /api/sessions/:id/steer`, Ablehnungen als 422 mit Satz, der
 * Agenten- und Fremdhost-Pfad und die Schritt-Freigabe.
 */
import { describe, expect, it } from "vitest";
import { httpFixture } from "./turn-choice.support.ts";

describe("Einmalwahl an der HTTP-Fläche (ADR-0155 §2, EPIC-P117 T117.4)", () => {
  it("Prompt mit model: 200, Echo session.steer.model, genau eine Zustellung — über den Neustart", async () => {
    const f = await httpFixture();
    try {
      const id = await f.idleSession();
      const res = await f.call("POST", `/api/sessions/${id}/steer`, { kind: "prompt", text: "Frage an b", model: "b", inputId: "in-1" });
      expect(res.statusCode).toBe(200);
      expect(res.json()).toEqual({ ok: true });
      const again = await f.call("POST", `/api/sessions/${id}/steer`, { kind: "prompt", text: "Frage an b", model: "b", inputId: "in-1" });
      expect(again.statusCode).toBe(200);
      expect(again.json()).toEqual({ ok: true, detail: "duplicate input ignored" });
      const other = await f.call("POST", `/api/sessions/${id}/steer`, { kind: "prompt", text: "Anderer Text", model: "b", inputId: "in-1" });
      expect(other.statusCode).toBe(422);
      expect(other.json()).toEqual({ ok: false, detail: "input conflict — dieselbe Anfrage-ID mit anderem Inhalt" });
      expect(f.adapter.steers).toHaveLength(0);
      expect(f.adapter.starts).toHaveLength(2);
      expect(f.adapter.starts.at(-1)?.args).toMatchObject({ turnModel: "b", oneTurn: true });
      expect(await f.events(id)).toEqual(
        expect.arrayContaining([
          { kind: "session.turn_model", inputId: "in-1", model: "b" },
          expect.objectContaining({ kind: "session.steer", steerKind: "prompt", ok: true, model: "b" }),
        ]),
      );
    } finally {
      await f.close();
    }
  });

  it("Ablehnung ist 422 mit deutschem Satz und null Zustellungen (nicht angebotene ID, ungültige ID)", async () => {
    const f = await httpFixture({ catalog: ["a", "b"] });
    try {
      const id = await f.idleSession();
      const notOffered = await f.call("POST", `/api/sessions/${id}/steer`, { kind: "prompt", text: "Frage", model: "c" });
      expect(notOffered.statusCode).toBe(422);
      expect(notOffered.json()).toMatchObject({ ok: false, detail: expect.stringMatching(/wird dort nicht angeboten/) });
      const invalid = await f.call("POST", `/api/sessions/${id}/steer`, { kind: "prompt", text: "Frage", model: "" });
      expect(invalid.statusCode).toBe(422);
      expect(invalid.json()).toMatchObject({ ok: false, detail: expect.stringMatching(/Modell-ID ist ungültig/) });
      expect(f.adapter.starts).toHaveLength(1);
      expect(f.adapter.steers).toHaveLength(0);
    } finally {
      await f.close();
    }
  });

  it("Agent und Fremdhost: die Einmalwahl wird abgelehnt — keine Freigabe angelegt, null Zustellungen", async () => {
    const f = await httpFixture({ approvals: true });
    try {
      const id = await f.idleSession();
      const agent = await f.call("POST", `/api/sessions/${id}/steer`, { kind: "prompt", text: "Frage an b", model: "b" }, f.agentToken());
      expect(agent.statusCode).toBe(422);
      expect(agent.json()).toMatchObject({ ok: false, detail: expect.stringMatching(/nur ein Mensch/) });
      const fleetToken = f.tokens.issue("fleet:home").token;
      const fleet = await f.call("POST", `/api/sessions/${id}/steer`, { kind: "prompt", text: "Frage an b", model: "b", inputId: "in-1" }, fleetToken);
      expect(fleet.statusCode).toBe(422);
      expect(fleet.json()).toMatchObject({ ok: false, detail: expect.stringMatching(/nur ein Mensch/) });

      const pending = await f.call("GET", "/api/approvals?status=pending");
      expect((pending.json() as unknown[]).length).toBe(0);
      expect(f.adapter.deliveries()).toBe(1);
      const kinds = (await f.events(id)).map((e) => e.kind);
      expect(kinds).not.toContain("session.agent_request");
      expect(kinds).not.toContain("session.steer_pending_approval");
      expect(kinds).not.toContain("session.turn_model");
    } finally {
      await f.close();
    }
  });

  it("Schritt-Freigabe: die Einmalwahl wartet wie jeder Prompt; nach der Freigabe läuft sie über den Neustart — genau einmal", async () => {
    const f = await httpFixture({ approvals: true });
    try {
      const id = await f.idleSession();
      const parked = await f.call("POST", `/api/sessions/${id}/steer`, { kind: "prompt", text: "Freigegebene Frage", model: "b" });
      expect(parked.statusCode).toBe(422);
      const approvalId = String((parked.json() as { detail: string }).detail).match(/pending approval (\S+)/)?.[1];
      expect(approvalId).toBeTruthy();
      expect(f.adapter.starts).toHaveLength(1); // geparkt: nichts zugestellt, kein Stopp, keine Absicht
      expect(f.adapter.stopCount()).toBe(0);
      expect((await f.events(id)).some((e) => e.kind === "session.turn_model")).toBe(false);

      const decide = await f.call("POST", `/api/approvals/${approvalId}/decide`, { decision: "approve" });
      expect(decide.statusCode).toBe(200);
      expect((decide.json() as { status: string }).status).toBe("approved");
      expect(f.adapter.steers).toHaveLength(0);
      expect(f.adapter.starts).toHaveLength(2);
      expect(f.adapter.starts.at(-1)?.args).toMatchObject({ turnModel: "b", oneTurn: true });
      expect(f.adapter.stopCount()).toBe(1);
      expect(await f.events(id)).toEqual(
        expect.arrayContaining([
          { kind: "session.turn_model", inputId: null, model: "b" },
          expect.objectContaining({ kind: "session.steer", steerKind: "prompt", ok: true, model: "b", approvalId }),
        ]),
      );
      expect((await f.call("GET", "/api/approvals?status=pending")).json()).toHaveLength(0);
    } finally {
      await f.close();
    }
  });
});
