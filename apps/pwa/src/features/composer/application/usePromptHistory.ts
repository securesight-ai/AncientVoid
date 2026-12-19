import { useEffect, useRef, useState } from "preact/hooks";
import {
  pfeilErlaubt,
  verlaufBlättern,
  type BlätterRichtung,
} from "../domain/prompt-history.ts";
import { useComposerFrame } from "./frame-context.ts";

/** ADR-0104: Prompt-Verlauf für ein Composer-Feld. */
export function usePromptHistory(opts: {
  historyScope?: string;
  historyTick?: number;
  value: string;
  onChange: (v: string) => void;
  inputRef: { current: HTMLTextAreaElement | null };
}) {
  const composerFrame = useComposerFrame();
  const { historyScope, historyTick, value, onChange, inputRef } = opts;
  const [verlauf, setVerlauf] = useState<string[]>(() => (historyScope ? composerFrame.stores.leseVerlauf(historyScope) : []));
  const [verlaufIndex, setVerlaufIndex] = useState(-1);
  const [verlaufOffen, setVerlaufOffen] = useState(false);
  const entwurfRef = useRef("");

  useEffect(() => {
    setVerlauf(historyScope ? composerFrame.stores.leseVerlauf(historyScope) : []);
    setVerlaufIndex(-1);
    entwurfRef.current = "";
  }, [historyScope, historyTick]);

  const imVerlaufBlättern = (richtung: BlätterRichtung): boolean => {
    if (verlauf.length === 0) return false;
    const feld = inputRef.current;
    const cursor = feld && typeof feld.selectionStart === "number" ? feld.selectionStart : value.length;
    if (!pfeilErlaubt(richtung, value, cursor, verlaufIndex)) return false;
    if (verlaufIndex < 0) entwurfRef.current = value;
    const erg = verlaufBlättern(verlauf, verlaufIndex, richtung, entwurfRef.current);
    setVerlaufIndex(erg.index);
    onChange(erg.text);
    requestAnimationFrame(() => {
      const f = inputRef.current;
      if (!f) return;
      f.focus();
      const ende = f.value.length;
      f.setSelectionRange(ende, ende);
    });
    return true;
  };

  const eintragNehmen = (eintrag: string) => {
    setVerlaufIndex(-1);
    entwurfRef.current = "";
    setVerlaufOffen(false);
    onChange(eintrag);
    inputRef.current?.focus();
  };

  const escapeVerlauf = (): boolean => {
    if (verlaufIndex >= 0) {
      onChange(entwurfRef.current);
      setVerlaufIndex(-1);
      entwurfRef.current = "";
      return true;
    }
    if (verlaufOffen) {
      setVerlaufOffen(false);
      return true;
    }
    return false;
  };

  return {
    verlauf,
    verlaufIndex,
    verlaufOffen,
    setVerlaufOffen,
    imVerlaufBlättern,
    eintragNehmen,
    escapeVerlauf,
  };
}
