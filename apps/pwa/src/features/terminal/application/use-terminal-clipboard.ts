import type { Terminal } from "@xterm/xterm";
import { useTerminalFrame } from "./frame-context.ts";
import { tTerminal } from "../i18n.ts";

interface Args {
  termRef: { current: Terminal | null };
  setError: (error: string | null) => void;
  leaveSelectMode: () => void;
}

/** Einfügen (Toolbar-Weg fürs Handy ohne Tastatur) und Kopieren der Markierung; Fehler gehen an `setError`. */
export function useTerminalClipboard({ termRef, setError, leaveSelectMode }: Args) {
  const ports = useTerminalFrame();

  const paste = () => {
    const term = termRef.current;
    const read = ports.clipboard.read;
    if (!term || !read) {
      setError(tTerminal("terminal.clipboard_unsupported"));
      return;
    }
    read()
      .then((text) => {
        if (text) term.paste(text);
      })
      .catch(() => setError(tTerminal("terminal.clipboard_denied")));
  };

  const copy = () => {
    const selection = termRef.current?.getSelection() ?? "";
    if (!selection) {
      setError(tTerminal("terminal.copy_empty"));
      return;
    }
    setError(null);
    leaveSelectMode();
    ports.clipboard.copy(selection);
  };

  return { paste, copy };
}
