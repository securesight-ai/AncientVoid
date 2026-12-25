import { describe, expect, it } from "vitest";
import { secondOpinionAtMessage, type SecondOpinionLinkDto } from "../../../src/features/session/domain/second-opinion-dto.ts";

const auftrag = (seq: number): SecondOpinionLinkDto => ({
  requestId: `r-${seq}`,
  state: "fertig",
  request: {
    requestId: `r-${seq}`,
    sourceSessionId: "s",
    kind: "message",
    subject: { seq },
    adapter: "omp",
    model: null,
    blind: false,
    contentHash: "h",
    actor: "Gerät",
    createdAt: "2026-12-25T10:00:00.000Z",
  },
  targetSessionId: "t",
  result: null,
  reason: null,
  late: 0,
});

describe("secondOpinionAtMessage (BUG-0467)", () => {
  it("die Karte bleibt an der Nachricht, an deren Abschnitt sie gewählt wurde — ob erster, mittlerer oder letzter", () => {
    const links = [auftrag(10), auftrag(12), auftrag(13), auftrag(20)];
    expect(secondOpinionAtMessage(links, 10, 13).map((l) => l.requestId)).toEqual(["r-10", "r-12", "r-13"]);
    // Eine Nachricht aus einem Abschnitt kennt keine Spanne; ein Auftrag an einer anderen Nachricht bleibt dort.
    expect(secondOpinionAtMessage(links, 20).map((l) => l.requestId)).toEqual(["r-20"]);
  });
});
