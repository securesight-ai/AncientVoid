import { useEffect, useRef, useState } from "preact/hooks";
import type { SearchAddon } from "@xterm/addon-search";
import { Button } from "../../../shared/ui/index.ts";
import { tTerminal } from "../i18n.ts";

export function TerminalSearch({ search, onClose }: { search: SearchAddon; onClose(): void }) {
  const [query, setQuery] = useState("");
  const [missing, setMissing] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => inputRef.current?.focus(), []);

  function find(previous: boolean) {
    if (!query) return;
    setMissing(!(previous ? search.findPrevious(query) : search.findNext(query)));
  }

  return (
    <form
      role="search"
      class="terminal-toolbar"
      onSubmit={(event) => {
        event.preventDefault();
        find(false);
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.preventDefault();
          onClose();
        } else if (event.key === "Enter" && event.shiftKey && event.target === inputRef.current) {
          event.preventDefault();
          find(true);
        }
      }}
    >
      <input
        ref={inputRef}
        class="terminal-search-query"
        type="search"
        aria-label={tTerminal("terminal.search")}
        placeholder={tTerminal("terminal.search")}
        autoComplete="off"
        value={query}
        onInput={(event) => {
          setQuery(event.currentTarget.value);
          setMissing(false);
        }}
      />
      <Button size="sm" type="submit" disabled={!query}>{tTerminal("terminal.search_next")}</Button>
      <Button size="sm" disabled={!query} onClick={() => find(true)}>{tTerminal("terminal.search_previous")}</Button>
      <Button size="sm" onClick={onClose}>{tTerminal("terminal.search_close")}</Button>
      <span class="terminal-state" role="status">{missing ? tTerminal("terminal.search_missing") : ""}</span>
    </form>
  );
}
