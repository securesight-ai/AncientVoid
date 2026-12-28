import { useEffect, useRef, useState } from "preact/hooks";
import type { VaultState } from "@ancientvoid/contracts";
import { Button } from "../../../shared/ui/index.ts";
import { tv } from "../i18n.ts";

const WAVES = Array.from({ length: 16 }, (_, i) => i);

/** Zierlinien aus dem Entwurf B der Notizen; sie tragen die Akzentfarbe und keine Information. */
function Wave() {
  return (
    <svg class="vault-wave" aria-hidden="true" preserveAspectRatio="none" viewBox="0 0 640 164" fill="none" stroke="currentColor">
      {WAVES.map((i) => (
        <path key={i} opacity={0.2 + i * 0.03} d={`M0 ${110 + i} Q100 ${40 + i * 4} 166 ${86 + i} T296 ${66 + i * 3} Q390 ${8 + i * 4} 460 ${60 + i * 3} T640 ${48 + i * 4}`} />
      ))}
    </svg>
  );
}

type Props = {
  state: VaultState;
  /** `null`, solange die Liste lädt. */
  count: number | null;
  pinned: number;
  creating: boolean;
  backDisabled: boolean;
  onBack: () => void;
  onCreate: (name: string, onDone: () => void) => void;
};

/** EPIC-P128 T128.25: Kopf der Sammlung. Schmal weicht er bei offener Notiz dem Weg zurück zur Liste. */
export function VaultCollection({ state, count, pinned, creating, backDisabled, onBack, onCreate }: Props) {
  const [name, setName] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const open = name !== null;
  useEffect(() => { if (open) input.current?.focus(); }, [open]);
  const submit = () => { if (name?.trim()) onCreate(name.trim(), () => setName(null)); };
  return (
    <>
      <header class="vault-collection">
        <Button class="vault-back" variant="subtle" data-testid="vault-back" onClick={onBack} disabled={backDisabled}>{tv("vault.switch_note", { folder: state.label ?? "" })}</Button>
        <div class="vault-collection-text">
          <span class="vault-eyebrow">{tv("vault.collection")}</span>
          <h2 class="vault-title" title={state.root ?? undefined}>{state.label}</h2>
          {count !== null && (
            <p class="dim">{count === 1 ? tv("vault.count_one") : tv("vault.count_many", { count })}{pinned > 0 && ` · ${tv("vault.count_pinned", { count: pinned })}`}</p>
          )}
        </div>
        <Wave />
        <Button class="vault-new-toggle" variant="primary" aria-expanded={open} onClick={() => setName(open ? null : "")}>{tv("vault.new_note")}</Button>
      </header>
      {open && (
        <form class="vault-new" onSubmit={(e) => { e.preventDefault(); submit(); }} onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); setName(null); } }}>
          <input ref={input} type="text" placeholder={tv("vault.new_note_md")} aria-label={tv("vault.new_note")} value={name ?? ""} onInput={(e) => setName((e.target as HTMLInputElement).value)} />
          <Button type="submit" disabled={creating || !name?.trim()}>{tv("vault.create")}</Button>
        </form>
      )}
    </>
  );
}
