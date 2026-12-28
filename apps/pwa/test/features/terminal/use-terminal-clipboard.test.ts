import { describe, expect, it, vi } from "vitest";

vi.mock("preact/hooks", async () => (await import("../../support/hook-runtime.ts")).hooks);

const { renderHook, settle } = await import("../../support/hook-runtime.ts");
const { useTerminalClipboard } = await import("../../../src/features/terminal/application/use-terminal-clipboard.ts");
const { PASTE_MAX_CHARS } = await import("../../../src/features/terminal/domain/paste.ts");

const OPEN = { readyState: 1 };

function setup(opts: { read?: () => Promise<string>; selection?: string; copied?: boolean; bracketed?: boolean } = {}) {
  const term = { paste: vi.fn(), getSelection: () => opts.selection ?? "", modes: { bracketedPasteMode: opts.bracketed ?? true } };
  const copy = vi.fn(async () => opts.copied ?? true);
  const setError = vi.fn();
  const leaveSelectMode = vi.fn();
  const wsRef = { current: { ...OPEN } as never };
  const view = renderHook(
    () => useTerminalClipboard({ termRef: { current: term as never }, wsRef, setError, leaveSelectMode }),
    { clipboard: { read: opts.read ?? null, copy } },
  );
  return { term, copy, setError, leaveSelectMode, wsRef, view };
}

describe("useTerminalClipboard: Einfügen", () => {
  it("fügt eine Zeile direkt ein, ohne abschließendes Enter", async () => {
    const s = setup({ read: async () => "ls\n" });
    s.view.result.paste();
    await settle();
    expect(s.term.paste).toHaveBeenCalledWith("ls");
  });

  it("meldet verweigertes und fehlendes Lesen", async () => {
    const denied = setup({ read: async () => { throw new Error("no"); } });
    denied.view.result.paste();
    await settle();
    expect(denied.setError).toHaveBeenCalledTimes(1);
    const missing = setup();
    missing.view.result.paste();
    expect(missing.setError).toHaveBeenCalledTimes(1);
  });

  it("hält mehrere Zeilen bis zur Bestätigung zurück und sendet den bearbeiteten Text", () => {
    const s = setup();
    s.view.result.offer("a\nb\n");
    s.view.rerender();
    expect(s.term.paste).not.toHaveBeenCalled();
    s.view.result.pending!.edit("a\nc\n");
    s.view.rerender();
    s.view.result.pending!.confirm();
    s.view.rerender();
    expect(s.term.paste).toHaveBeenCalledExactlyOnceWith("a\nc");
    expect(s.view.result.pending).toBeNull();
  });

  it("ohne Einfügeklammer geht nur eine einzelne Zeile hinaus", () => {
    const s = setup({ bracketed: false });
    s.view.result.offer("a\nb");
    s.view.rerender();
    s.view.result.pending!.confirm();
    expect(s.term.paste).not.toHaveBeenCalled();
    s.view.result.pending!.edit("a && b");
    s.view.rerender();
    s.view.result.pending!.confirm();
    expect(s.term.paste).toHaveBeenCalledWith("a && b");
  });

  it("wechselt die Verbindung, bleibt der Entwurf und nichts wird gesendet (AC-P128-4)", () => {
    const s = setup();
    s.view.result.offer("a\nb");
    s.view.rerender();
    s.wsRef.current = { ...OPEN } as never;
    s.view.result.pending!.confirm();
    s.view.rerender();
    expect(s.term.paste).not.toHaveBeenCalled();
    expect(s.view.result.pending!.text).toBe("a\nb");
    s.view.result.pending!.retarget();
    s.view.rerender();
    s.view.result.pending!.confirm();
    expect(s.term.paste).toHaveBeenCalledWith("a\nb");
  });

  it("lehnt zu große Texte ab", () => {
    const s = setup();
    s.view.result.offer("x".repeat(PASTE_MAX_CHARS + 1));
    expect(s.term.paste).not.toHaveBeenCalled();
    expect(s.setError).toHaveBeenCalledTimes(1);
  });
});

describe("useTerminalClipboard: Kopieren", () => {
  it("meldet Kopiert erst nach der Bestätigung und verlässt dann den Markier-Modus", async () => {
    const s = setup({ selection: "abc" });
    const done = s.view.result.copy();
    s.view.rerender();
    expect(s.view.result.copied).toBe(false);
    await done;
    s.view.rerender();
    expect(s.copy).toHaveBeenCalledWith("abc");
    expect(s.view.result.copied).toBe(true);
    expect(s.leaveSelectMode).toHaveBeenCalled();
    s.view.unmount();
  });

  it("zeigt den Fehlschlag, die Markierung bleibt", async () => {
    const s = setup({ selection: "abc", copied: false });
    await s.view.result.copy();
    s.view.rerender();
    expect(s.view.result.copied).toBe(false);
    expect(s.leaveSelectMode).not.toHaveBeenCalled();
    expect(s.setError).toHaveBeenLastCalledWith(expect.any(String));
  });

  it("ohne Markierung kommt ein Hinweis", async () => {
    const s = setup();
    await s.view.result.copy();
    expect(s.copy).not.toHaveBeenCalled();
    expect(s.setError).toHaveBeenCalledTimes(1);
  });
});
