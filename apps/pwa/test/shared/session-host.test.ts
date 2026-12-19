import { afterEach, describe, expect, it } from "vitest";
import { learnSelfHostId, remoteHost, setSelfHostId } from "../../src/shared/session/host.ts";

describe("BUG-0420 — der eigene Hub bleibt auch im Popout-Fenster der eigene", () => {
  afterEach(() => setSelfHostId(null));

  it("ohne Kenntnis der eigenen Id gilt die eigene Session als fremd (Zustand im frischen Fenster)", () => {
    expect(remoteHost("omarchy")).toBe("omarchy");
  });

  it("nach learnSelfHostId ist die eigene Id kein fremder Rechner, ein anderer schon", async () => {
    await learnSelfHostId(async () => ({ hostId: "omarchy" }));
    expect(remoteHost("omarchy")).toBeNull();
    expect(remoteHost("laptop")).toBe("laptop");
  });

  it("ein fehlgeschlagenes hello lässt die Id unbekannt, ohne zu werfen", async () => {
    setSelfHostId("omarchy");
    await learnSelfHostId(async () => {
      throw new Error("offline");
    });
    expect(remoteHost("omarchy")).toBe("omarchy");
  });
});
