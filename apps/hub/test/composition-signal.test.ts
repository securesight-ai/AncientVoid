/**
 * BUG-0398 — jedes weitere Signal (SIGINT, SIGTERM) startete einen zweiten parallelen `stopAll`:
 * derselbe Stopp zweimal, die DB zweimal geschlossen — der Hub endete mit Exit 1 statt geordnet.
 */
import { describe, expect, it, vi } from "vitest";
import { shutdownOnce, type Stoppable } from "../src/composition/lifecycle.ts";

function liste(log: string[]): Stoppable[] {
  return [
    { name: "db", stop: () => { log.push("db"); } },
    {
      name: "sessions",
      stop: async () => {
        log.push("sessions");
        await new Promise<void>((resolve) => setTimeout(resolve, 20));
      },
    },
  ];
}

describe("shutdownOnce — ein Stopp, egal wie viele Signale kommen (BUG-0398)", () => {
  it("ein zweites Signal während des laufenden Stopps startet keinen zweiten Stopp", async () => {
    const log: string[] = [];
    const info = vi.fn();
    const shutdown = shutdownOnce(liste(log), info);
    const erster = shutdown("SIGTERM");
    await Promise.resolve();
    const zweiter = shutdown("SIGINT");
    await Promise.all([erster, zweiter]);
    expect(log).toEqual(["sessions", "db"]);
    expect(info).toHaveBeenCalledTimes(2);
    expect(info).toHaveBeenLastCalledWith("shutting down — Stopp läuft bereits", { signal: "SIGINT" });
  });

  it("ohne zweites Signal: eine Meldung, ein Stopp", async () => {
    const log: string[] = [];
    const info = vi.fn();
    await shutdownOnce(liste(log), info)("SIGTERM");
    expect(log).toEqual(["sessions", "db"]);
    expect(info).toHaveBeenCalledExactlyOnceWith("shutting down", { signal: "SIGTERM" });
  });
});
