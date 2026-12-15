import type { VaultState } from "@ancientvoid/contracts";
import { Button } from "../../../shared/ui/index.ts";
import { tv } from "../i18n.ts";

type Props = {
  state: VaultState;
  newName: string;
  creating: boolean;
  filter: string;
  onNewName: (v: string) => void;
  onFilter: (v: string) => void;
  onCreate: () => void;
  onChangeFolder: () => void;
};

/** Kopfleiste der Notizen: Ordner wechseln, neue Notiz, Suche (aus VaultPane, T112.121). */
export function VaultToolbar({ state, newName, creating, filter, onNewName, onFilter, onCreate, onChangeFolder }: Props) {
  return (
    <div class="vault-toolbar">
      <div class="vault-head">
        <span class="vault-title" title={state.root ?? undefined}>📂 {state.label}</span>
        <Button size="sm" variant="subtle" onClick={onChangeFolder}>{tv("vault.change_folder")}</Button>
      </div>
      <div class="vault-new">
        <input
          type="text"
          placeholder={tv("vault.new_note_md")}
          aria-label={tv("vault.new_note")}
          value={newName}
          onInput={(e) => onNewName((e.target as HTMLInputElement).value)}
          onKeyDown={(e) => e.key === "Enter" && onCreate()}
        />
        <Button onClick={onCreate} disabled={creating || newName.trim() === ""}>{tv("vault.create")}</Button>
      </div>
      <div class="vault-search">
        <input
          type="search"
          placeholder={tv("vault.search_note2")}
          aria-label={tv("vault.search_note")}
          data-testid="vault-search"
          value={filter}
          onInput={(e) => onFilter((e.target as HTMLInputElement).value)}
        />
      </div>
    </div>
  );
}
