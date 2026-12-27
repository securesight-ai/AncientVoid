import { useState } from "preact/hooks";
import { initialPrompt } from "../application/initial-prompt.ts";
import type { SessionClient } from "../application/ports.ts";
import { tSession } from "../i18n.ts";

export function InitialPrompt({ api, id, lastSeq }: { api: SessionClient; id: string; lastSeq: number }) {
  const [text, setText] = useState<string | null>(null);
  const [state, setState] = useState<"idle" | "loading" | "ready" | "failed">("idle");
  const load = async () => {
    if (state === "loading" || state === "ready") return;
    setState("loading");
    try {
      setText(await initialPrompt(api, id, lastSeq));
      setState("ready");
    } catch {
      setState("failed");
    }
  };
  return (
    <details onToggle={(e) => { if (e.currentTarget.open) void load(); }}>
      <summary>{tSession("session.start_prompt")}</summary>
      {state === "ready" ? (
        <pre style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere", maxHeight: "40vh", overflow: "auto" }}>
          {text ?? tSession("session.no_start_prompt")}
        </pre>
      ) : <span role="status">{state === "failed" ? tSession("session.prompt_failed") : "…"}</span>}
    </details>
  );
}
