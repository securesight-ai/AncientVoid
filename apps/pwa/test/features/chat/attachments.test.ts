import { describe, expect, it } from "vitest";
import {
  MAX_ATTACHMENT_BYTES,
  attachmentLabel,
  dedupeAttachments,
  formatBytes,
  rejectPick,
} from "../../../src/features/chat/domain/attachments.ts";

describe("chat: Anhänge (domain)", () => {
  it("leere und zu große Dateien werden ehrlich abgewiesen", () => {
    expect(rejectPick({ name: "bild.png", mimeType: "image/png", bytes: 0 })).toBe("empty");
    expect(rejectPick({ name: "bild.png", mimeType: "image/png", bytes: MAX_ATTACHMENT_BYTES })).toBeNull();
    expect(rejectPick({ name: "kino.mkv", mimeType: "video/x-matroska", bytes: MAX_ATTACHMENT_BYTES + 1 })).toBe("too_big");
  });

  it("Größen in Alltagssprache", () => {
    expect(formatBytes(840)).toBe("840 B");
    expect(formatBytes(2048)).toBe("2 KB");
    expect(formatBytes(1_500_000)).toBe("1,4 MB");
    expect(formatBytes(-1)).toBe("");
  });

  it("Chip-Text: langer Name wird gekürzt, die Größe hängt dran", () => {
    const short = attachmentLabel({ name: "reifen.pdf", mimeType: "application/pdf", bytes: 1024 });
    expect(short).toBe("reifen.pdf · 1 KB");
    const long = attachmentLabel({ name: "x".repeat(60), mimeType: "text/plain", bytes: 2048 });
    expect(long.length).toBeLessThanOrEqual(46);
    expect(long.endsWith("· 2 KB")).toBe(true);
  });

  it("derselbe Inhalt zweimal gewählt bleibt ein Anhang", () => {
    const rows = [{ id: "a" }, { id: "b" }, { id: "a" }];
    expect(dedupeAttachments(rows).map((r) => r.id)).toEqual(["a", "b"]);
  });
});
