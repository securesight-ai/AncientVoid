import { describe, expect, it } from "vitest";
import { sectionOf, SECTION_ORDER, SECTION_TITLE } from "../../../src/features/overview/application/queue.ts";
import type { OverviewDisplay } from "../../../src/features/overview/application/ports.ts";

const Anzeige: OverviewDisplay = {
  state: ({ status }) => status,
  label: (state) => state,
  needsYou: (state) => state === "approval",
};

const Chat = "/home/kaib/repos/ancientvoid-chat";

describe("Die Unterhaltungen der Chat-Fläche haben ihre eigene Gruppe", () => {
  it("steht ganz vorn in der Reihenfolge der Gruppen und trägt ihren Namen", () => {
    expect(SECTION_ORDER).toContain("chat");
    expect(SECTION_TITLE.chat).toBe("Chat");
  });

  it("ordnet eine Unterhaltung aus dem Chat-Ordner ein, auch wenn sie fertig ist", () => {
    expect(sectionOf(Anzeige, { status: "idle", pinned: false, doneAt: null, project: Chat }, false, Chat)).toBe("chat");
  });

  it("lässt eine gewöhnliche Sitzung in ihren Gruppen, wo sie war", () => {
    expect(sectionOf(Anzeige, { status: "approval", pinned: false, doneAt: null, project: "/home/kaib/repos/AncientVoid" }, false, Chat)).toBe("braucht");
    expect(sectionOf(Anzeige, { status: "working", pinned: false, doneAt: null, project: "/home/kaib/repos/AncientVoid" }, false, Chat)).toBe("aktiv");
    expect(sectionOf(Anzeige, { status: "idle", pinned: true, doneAt: null, project: "/home/kaib/repos/AncientVoid" }, false, Chat)).toBe("pins");
  });

  it("verschwindet aus allen anderen Gruppen, sobald die eigene Gruppe gilt", () => {
    const chat = { status: "approval", pinned: true, doneAt: "2026-12-29T10:00:00Z", project: Chat };
    const ohne = sectionOf(Anzeige, chat, false, null);
    const mit = sectionOf(Anzeige, chat, false, Chat);
    expect(ohne).not.toBe("chat");
    expect(mit).toBe("chat");
  });
});
