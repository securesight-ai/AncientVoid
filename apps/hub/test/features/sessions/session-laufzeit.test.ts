import { describe, expect, it } from "vitest";
import { SessionLaufzeit } from "../../../src/features/sessions/application/session-laufzeit.ts";

describe("T112.46 SessionLaufzeit", () => {
  it("hält Zustand und Signale ohne Ports", () => {
    const laufzeit = new SessionLaufzeit();
    expect(laufzeit.live.size).toBe(0);
    expect(laufzeit.shuttingDown).toBe(false);
    let seen = 0;
    const off = laufzeit.signale.on("status-changed", () => {
      seen += 1;
    });
    laufzeit.signale.emit("status-changed", { sessionId: "s1", status: "idle" });
    expect(seen).toBe(1);
    off();
    laufzeit.signale.emit("status-changed", { sessionId: "s1", status: "idle" });
    expect(seen).toBe(1);
  });
});
