import { tChat } from "../i18n.ts";
import { ChatIcon } from "./ChatIcon.tsx";

export function ChatSurfaceTools({
  sheet,
  railOpen,
  runtimeLabel,
  onHistory,
  onAppearance,
  onRuntime,
}: {
  sheet: string;
  railOpen: boolean;
  runtimeLabel: string;
  onHistory(): void;
  onAppearance(): void;
  onRuntime(): void;
}) {
  return (
    <>
      <button
        class={`chat-tool${railOpen ? " is-on" : ""}`}
        type="button"
        aria-label={tChat("chat.history")}
        aria-pressed={railOpen}
        title={tChat(railOpen ? "chat.history_collapse" : "chat.history_expand")}
        onClick={onHistory}
      >
        <ChatIcon name="history" />
        <span class="chat-tool-label">{tChat("chat.history")}</span>
      </button>
      <button
        class={`chat-tool${sheet === "appearance" ? " is-on" : ""}`}
        type="button"
        aria-label={tChat("chat.customize")}
        onClick={onAppearance}
      >
        <ChatIcon name="sliders" />
        <span class="chat-tool-label">{tChat("chat.customize")}</span>
      </button>
      <button
        class={`chat-runtime-chip${sheet === "runtime" ? " is-on" : ""}`}
        type="button"
        aria-label={tChat("chat.runtime")}
        title={runtimeLabel}
        onClick={onRuntime}
      >
        {runtimeLabel}
      </button>
    </>
  );
}
