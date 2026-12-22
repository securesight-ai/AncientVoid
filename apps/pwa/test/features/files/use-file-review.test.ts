import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FileMeta } from "@ancientvoid/contracts";
import type { FilesApi } from "../../../src/features/files/application/ports.ts";

/** T112.147: Diagnose und Datei-Feedback laufen über Hooks der application; `preact/hooks` ist gestubbt
 * (Zustand als Slots, Effekte laufen sofort). */
const slots: unknown[] = [];
let cursor = 0;
vi.mock("preact/hooks", () => ({
  useState: (initial: unknown) => {
    const i = cursor++;
    if (!(i in slots)) slots[i] = initial;
    return [slots[i], (v: unknown) => { slots[i] = v; }] as const;
  },
  useEffect: () => undefined,
}));

const { useDiagnostics, useFeedbackSend } = await import("../../../src/features/files/application/use-file-review.ts");
const meta = { path: "a.ts" } as FileMeta;
const api = {
  diagnosticsRun: vi.fn(),
  diagnosticsTrust: vi.fn(),
  diagnosticsSetTrust: vi.fn(),
  fileFeedbackPreview: vi.fn(),
  fileFeedbackSend: vi.fn(),
};
const asApi = api as unknown as FilesApi;

describe("useDiagnostics", () => {
  beforeEach(() => { slots.length = 0; cursor = 0; vi.clearAllMocks(); });

  it("gibt das Ergebnis der Prüfung an den Aufrufer", async () => {
    const result = { state: "ok" };
    api.diagnosticsRun.mockResolvedValue(result);
    const onResult = vi.fn();
    await useDiagnostics(asApi, "project=x", meta, onResult).run();
    expect(api.diagnosticsRun).toHaveBeenCalledWith("project=x", "a.ts");
    expect(onResult).toHaveBeenCalledWith(result);
  });

  it("zeigt den Fehlertext, wenn die Prüfung scheitert", async () => {
    api.diagnosticsRun.mockRejectedValue(new Error("Prüfer weg"));
    await useDiagnostics(asApi, "project=x", meta, vi.fn()).run();
    cursor = 0;
    expect(useDiagnostics(asApi, "project=x", meta, vi.fn()).error).toBe("Prüfer weg");
  });
});

describe("useFeedbackSend", () => {
  beforeEach(() => { slots.length = 0; cursor = 0; vi.clearAllMocks(); });

  it("sendet mit Operations-Id und räumt danach auf", async () => {
    api.fileFeedbackSend.mockResolvedValue({ ok: true });
    const onSent = vi.fn();
    await useFeedbackSend(asApi, "s1", [], onSent).send();
    expect(api.fileFeedbackSend).toHaveBeenCalledWith("s1", [], expect.any(String));
    expect(onSent).toHaveBeenCalled();
    cursor = 0;
    expect(useFeedbackSend(asApi, "s1", [], onSent).status).toBe("Gesendet.");
  });

  it("räumt nicht auf, wenn das Senden scheitert", async () => {
    api.fileFeedbackSend.mockRejectedValue(new Error("abgewiesen"));
    const onSent = vi.fn();
    await useFeedbackSend(asApi, "s1", [], onSent).send();
    expect(onSent).not.toHaveBeenCalled();
    cursor = 0;
    expect(useFeedbackSend(asApi, "s1", [], onSent).status).toBe("abgewiesen");
  });
});
