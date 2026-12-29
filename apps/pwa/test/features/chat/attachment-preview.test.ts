import { describe, expect, it, vi } from "vitest";
import { attachmentPreview } from "../../../src/features/chat/application/attachments.ts";

describe("Vorschau eines Anhangs", () => {
  it("reicht die Bildadresse weiter", async () => {
    const fertig = vi.fn();
    await attachmentPreview(async () => "bild-adresse", "anhang-1", fertig);
    expect(fertig).toHaveBeenCalledWith("bild-adresse");
  });

  it("meldet nichts, wenn die Adresse fehlt", async () => {
    const fertig = vi.fn();
    await attachmentPreview(async () => null, "anhang-2", fertig);
    expect(fertig).toHaveBeenCalledWith(null);
  });

  it("meldet nichts, wenn der Abruf fehlschlaegt", async () => {
    const fertig = vi.fn();
    await attachmentPreview(async () => {
      throw new Error("kein Netz");
    }, "anhang-3", fertig);
    expect(fertig).toHaveBeenCalledWith(null);
  });

  it("nimmt keinen Blendwerk-Wert als Bild", async () => {
    const fertig = vi.fn();
    await attachmentPreview(async () => 42 as unknown as string, "anhang-4", fertig);
    expect(fertig).toHaveBeenCalledWith(null);
  });
});
