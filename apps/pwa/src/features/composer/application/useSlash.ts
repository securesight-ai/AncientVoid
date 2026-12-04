import { useEffect, useMemo, useState } from "preact/hooks";
import {
  commandsForScope,
  slashNotice,
  slashSuggestions,
  type SlashCommand,
} from "./slash.ts";

/** ADR-0042: Slash-Vorschläge und Hinweis. */
export function useSlash(opts: {
  value: string;
  commands?: readonly SlashCommand[];
  commandScope?: "start" | "steer";
}) {
  const { value, commands, commandScope } = opts;
  const scopedCommands = useMemo(
    () => commandsForScope(commands, commandScope ?? "steer"),
    [commands, commandScope],
  );
  const suggestions = useMemo(() => slashSuggestions(value, scopedCommands), [value, scopedCommands]);
  const slashHint = slashNotice(value, scopedCommands);
  const [slashIndex, setSlashIndex] = useState(0);
  useEffect(() => setSlashIndex(0), [suggestions.length]);
  return { suggestions, slashHint, slashIndex, setSlashIndex };
}
