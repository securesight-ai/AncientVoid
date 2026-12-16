import { describe, expect, it } from "vitest";
import { tailGapEvent } from "../../../src/features/session/domain/tail-gap.ts";
import { showInChat } from "../../../src/features/session/domain/event-filter.ts";
import { turnsOf } from "../../../src/features/session/domain/turns.ts";
import type { NormalizedEvent } from "../../../src/shared/session/ws.ts";

describe("tail gap notice (BUG-0404)", () => {
  const event = (seq: number, type: string) =>
    ({ seq, ts: "", sessionId: "s", type, summary: `#${seq}`, payload: {}, blobRef: null }) as NormalizedEvent;

  it("names the missing range on a system row at the first missing seq", () => {
    const notice = tailGapEvent({ sessionId: "s", from: 4, to: 7, now: "2026-12-16T12:00:00.000Z" });
    expect(notice).toMatchObject({ seq: 4, type: "system", sessionId: "s", blobRef: null, ts: "2026-12-16T12:00:00.000Z", payload: { kind: "session.tail_gap", from: 4, to: 6 } });
    expect(notice.summary).toBe("Verlauf unvollständig: 3 Ereignisse fehlen (#4 → #6)");
    expect(tailGapEvent({ sessionId: "s", from: 4, to: 5 }).summary).toBe("Verlauf unvollständig: 1 Ereignis fehlt (#4)");
  });

  it("stays in the chat in every filter and does not open or close a turn", () => {
    const notice = tailGapEvent({ sessionId: "s", from: 4, to: 5 });
    expect(showInChat(notice)).toBe(true);
    const items = turnsOf([event(3, "assistant"), notice, event(5, "user")], true);
    expect(items.map((item) => item.kind === "event" && item.event.seq)).toEqual([3, 4, 5]);
  });
});
