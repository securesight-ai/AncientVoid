import { describe, expect, it } from "vitest";
import {
  MAX_ATTACHMENT_BYTES,
  attachmentLabel,
  dedupeAttachments,
  formatBytes,
  rejectPick,
} from "../../../src/features/chat/domain/attachments.ts";
import { uploadAttachments } from "../../../src/features/chat/application/attachments.ts";
import type { ChatAttachmentPort, ChatUploadOutcome } from "../../../src/features/chat/application/ports.ts";

const pick = (name: string, mimeType: string, bytes: number): File => ({ name, type: mimeType, size: bytes }) as unknown as File;

describe("chat: Anhänge (domain)", () => {
  it("leere und zu große Dateien werden ehrlich abgewiesen", () => {
    expect(rejectPick({ name: "bild.png", mimeType: "image/png", bytes: 0 })).toBe("empty_file");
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

  it("lädt Foto und Audio nacheinander und weist leere/zu große Dateien ehrlich ab", async () => {
    const uploaded: string[] = [];
    const port: ChatAttachmentPort = {
      upload: async (file): Promise<ChatUploadOutcome> => {
        uploaded.push(file.name);
        if (file.name === "kaputt.wav") return { ok: false, reason: "failed" };
        return { ok: true, ref: { id: `id-${file.name}`, name: file.name, mimeType: file.type, bytes: file.size } };
      },
    };
    const result = await new Promise<{ refs: string[]; failure: string | null }>((done) => {
      uploadAttachments(
        port,
        [
          pick("leer.txt", "text/plain", 0),
          pick("foto.png", "image/png", 1167),
          pick("ansage.wav", "audio/wav", 32044),
          pick("kaputt.wav", "audio/wav", 10),
          pick("zu-gross.pdf", "application/pdf", MAX_ATTACHMENT_BYTES + 1),
        ],
        (out) => done({ refs: out.refs.map((one) => one.name), failure: out.failure }),
      );
    });
    expect(uploaded).toEqual(["foto.png", "ansage.wav", "kaputt.wav"]);
    expect(result).toEqual({ refs: ["foto.png", "ansage.wav"], failure: "too_big" });

    const empty = await new Promise<{ refs: string[]; failure: string | null }>((done) => {
      uploadAttachments(port, [], (out) => done({ refs: out.refs.map((one) => one.name), failure: out.failure }));
    });
    expect(empty).toEqual({ refs: [], failure: null });
  });
});
