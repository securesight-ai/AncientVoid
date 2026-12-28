import { tChat } from "../i18n.ts";
import { ChatIcon } from "./ChatIcon.tsx";

export function ChatSurfaceTools({
  sheet,
  runtimeLabel,
  onHistory,
  onAppearance,
  onRuntime,
}: {
  sheet: string;
  runtimeLabel: string;
  onHistory(): void;
  onAppearance(): void;
  onRuntime(): void;
}) {
  return (
    <>
      <button
        class={`chat-tool${sheet === "history" ? " is-on" : ""}`}
        type="button"
        aria-label={tChat("chat.history")}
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
