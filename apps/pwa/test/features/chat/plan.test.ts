import { describe, expect, it } from "vitest";
import { chatPlanOf } from "../../../src/features/chat/domain/plan.ts";
import type { ChatEvent } from "../../../src/features/chat/domain/transcript.ts";

const at = (seq: number) => `2026-12-29T10:00:${String(seq).padStart(2, "0")}Z`;
const user = (seq: number): ChatEvent => ({ seq, ts: at(seq), sessionId: "s", type: "user", summary: "", payload: { text: "Frage" }, blobRef: null });
const plan = (seq: number, ...states: string[]): ChatEvent => ({
  seq, ts: at(seq), sessionId: "s", type: "system", summary: "", blobRef: null,
  payload: {
    kind: "session.plan_updated", createdAt: 1, updatedAt: seq,
    tasks: states.map((status, i) => ({ id: `t${i}`, title: `Schritt ${i + 1}`, status, order: i, createdAt: 1, updatedAt: seq })),
  },
});

describe("chat: To-do-Liste (ADR-0180)", () => {
  it("zeigt Fortschritt und laufenden Schritt aus dem Stand des Hubs, ohne Gestrichenes", () => {
    expect(chatPlanOf([user(1), plan(2, "pending", "pending", "pending"), plan(3, "completed", "in_progress", "cancelled")])).toMatchObject({
      done: 1, total: 2, current: "Schritt 2", tasks: [{ status: "completed" }, { status: "in_progress" }],
    });
  });

  it("zeigt nichts ohne Liste, bei nur einem Schritt und wenn die fertige Liste zu einer früheren Frage gehört", () => {
    expect(chatPlanOf([user(1)])).toBeNull();
    expect(chatPlanOf([user(1), plan(2, "in_progress")])).toBeNull();
    const fertig = [user(1), plan(2, "completed", "completed")];
    expect(chatPlanOf(fertig)).toMatchObject({ done: 2, total: 2, current: null });
    expect(chatPlanOf([...fertig, user(3)])).toBeNull();
    // Offenes bleibt auch nach einer neuen Frage sichtbar.
    expect(chatPlanOf([user(1), plan(2, "completed", "pending"), user(3)])).toMatchObject({ done: 1 });
  });
});
