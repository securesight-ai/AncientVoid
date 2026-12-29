import { describe, expect, it } from "vitest";
import { cardsOf, fileAt, fileKind } from "../../../src/features/chat/domain/files.ts";
import { transcriptOf, type ChatAnswer, type ChatEvent } from "../../../src/features/chat/domain/transcript.ts";
import { parseInline } from "../../../src/shared/ui/markdown.ts";

const ev = (seq: number, type: string, payload: Record<string, unknown>): ChatEvent => ({ seq, ts: "2026-12-29T10:00:00Z", sessionId: "s", type, summary: "", payload, blobRef: null });
const ref = (path: string, family: string | null, origin = "named") => ({ name: path.split("/").pop(), path, mimeType: "x/y", bytes: 2048, family, origin, hash: null });
const found = (seq: number, ...artifacts: unknown[]) => ev(seq, "system", { kind: "session.artifacts", artifacts, omitted: 0, reason: null });
const saved = (seq: number, path: string, attachmentId: string) => ev(seq, "system", { kind: "session.artifact_saved", path, attachmentId });
const answers = (events: ChatEvent[]) => transcriptOf(events).filter((entry): entry is ChatAnswer => entry.kind === "answer");

describe("chat: Dateien einer Antwort (P0057)", () => {
  it("jede Antwort behält ihren Stand: eine später überschriebene Vorschau ändert die ältere nicht", () => {
    const [first, second] = answers([
      ev(1, "user", { text: "PDF" }), ev(2, "assistant", { text: "Eins" }), found(3, ref("v/seite.jpg", "image")), saved(4, "v/seite.jpg", "a".repeat(64)),
      ev(5, "user", { text: "Ohne Rand" }), ev(6, "assistant", { text: "Zwei" }), found(7, ref("v/seite.jpg", "image"), ref("neu.pdf", "pdf", "found")), saved(8, "v/seite.jpg", "b".repeat(64)),
    ]);
    expect(fileAt(first!.files, "./v/seite.jpg")).toMatchObject({ image: true, attachmentId: "a".repeat(64) });
    expect(fileAt(second!.files, "v/seite.jpg")!.attachmentId).toBe("b".repeat(64));
    expect(fileAt(second!.files, "neu.pdf")!.attachmentId).toBeNull();
  });

  it("zeigt als Karte nur, was nicht schon als Bild dasteht, und keinen beiläufigen Programmtext", () => {
    const [answer] = answers([ev(1, "assistant", { text: "![Seite](v/seite%201.jpg) und [Beleg neu.pdf](Beleg neu.pdf)" }), found(2, ref("v/seite 1.jpg", "image"), ref("Beleg neu.pdf", "pdf"), ref("bau.py", "text", "written"))]);
    expect(cardsOf(answer!.text, answer!.files).map((file) => file.name)).toEqual(["Beleg neu.pdf"]);
    expect(fileKind("Beleg neu.pdf")).toBe("PDF");
  });

  it("ein Linkziel mit Leerzeichen ist eine Datei, wenn es eine Endung hat; sonst bleibt der Text", () => {
    expect(parseInline("[Beleg](Beleg neu.pdf)")).toMatchObject([{ kind: "link", href: "Beleg neu.pdf", internal: true }]);
    expect(parseInline("![S](v/seite 1.jpg)")).toMatchObject([{ kind: "image", src: "v/seite 1.jpg" }]);
    for (const text of ["[x](nur ein Satz)", "[x](javascript: a.js)", "[x](/etc/mein pass.txt)", "[x](a/../b c.txt)"]) expect(parseInline(text).every((node) => node.kind === "text"), text).toBe(true);
  });
});
