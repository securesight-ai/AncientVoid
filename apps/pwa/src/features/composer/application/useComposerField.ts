import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import type { ComposerClient, ComposerFieldId } from "./ports.ts";
import { useComposerFrame } from "./frame-context.ts";

/** Feld-Zustand: Expand, Touch, Auto-Grow, Bildpfade, command-context. */
export function useComposerField(opts: {
  api: ComposerClient;
  value: string;
  onChange: (v: string) => void;
  fieldId?: ComposerFieldId;
}) {
  const composerFrame = useComposerFrame();
  const { api, value, onChange, fieldId } = opts;
  const valueRef = useRef(value);
  valueRef.current = value;
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const handle = useMemo(() => ({ get: () => valueRef.current, set: (t: string) => onChangeRef.current(t) }), []);
  useEffect(() => (fieldId ? composerFrame.shell.registerField(fieldId, handle) : undefined), [fieldId, handle]);

  const inputRef = useRef<HTMLTextAreaElement>(null);
  const [expanded, setExpanded] = useState(false);
  const [touched, setTouched] = useState(false);
  const [pfadHinweis, setPfadHinweis] = useState("");

  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    if (!value && !expanded) {
      el.style.height = "";
      return;
    }
    if (el.scrollHeight > el.offsetHeight) el.style.height = `${el.scrollHeight}px`;
  }, [value, expanded]);

  useEffect(() => {
    if (!expanded) inputRef.current?.style.setProperty("height", "");
  }, [expanded]);

  async function ausPfadenEinhaengen(pfade: string[]): Promise<void> {
    setPfadHinweis("");
    for (const pfad of pfade) {
      try {
        composerFrame.shell.requestAttach(await api.localImageFile(pfad));
      } catch (fehler) {
        setPfadHinweis(fehler instanceof Error ? fehler.message : "Bild nicht abrufbar");
      }
    }
  }

  return {
    inputRef,
    handle,
    expanded,
    setExpanded,
    touched,
    setTouched,
    pfadHinweis,
    ausPfadenEinhaengen,
  };
}
