import { describe, expect, it, vi } from "vitest";

vi.mock("preact/hooks", async () => (await import("../../support/hook-runtime.ts")).hooks);

const { renderHook, settle } = await import("../../support/hook-runtime.ts");
const { useTerminalClipboard } = await import("../../../src/features/terminal/application/use-terminal-clipboard.ts");

function setup(read: (() => Promise<string>) | undefined, selection = "") {
  const term = { paste: vi.fn(), getSelection: () => selection };
  const copy = vi.fn();
  const setError = vi.fn();
  const leaveSelectMode = vi.fn();
  const view = renderHook(() => useTerminalClipboard({ termRef: { current: term as never }, setError, leaveSelectMode }), { clipboard: { read, copy } });
  return { term, copy, setError, leaveSelectMode, view };
}

describe("useTerminalClipboard", () => {
  it("fügt den gelesenen Text ein", async () => {
    const s = setup(async () => "ls");
    s.view.result.paste();
    await settle();
    expect(s.term.paste).toHaveBeenCalledWith("ls");
    expect(s.setError).not.toHaveBeenCalled();
  });

  it("meldet verweigertes und fehlendes Lesen", async () => {
    const denied = setup(async () => { throw new Error("no"); });
    denied.view.result.paste();
    await settle();
    expect(denied.setError).toHaveBeenCalledTimes(1);
    const missing = setup(undefined);
    missing.view.result.paste();
    expect(missing.setError).toHaveBeenCalledTimes(1);
  });

  it("kopiert die Markierung und verlässt den Markier-Modus; ohne Markierung Fehler", () => {
    const s = setup(undefined, "abc");
    s.view.result.copy();
    expect(s.copy).toHaveBeenCalledWith("abc");
    expect(s.leaveSelectMode).toHaveBeenCalled();
    expect(s.setError).toHaveBeenCalledWith(null);
    const empty = setup(undefined, "");
    empty.view.result.copy();
    expect(empty.copy).not.toHaveBeenCalled();
    expect(empty.setError).toHaveBeenCalledTimes(1);
  });
});
