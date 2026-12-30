import type { ChatSource } from "../domain/sources.ts";
import type { ChatFrame } from "../application/frame.ts";
import { angebot } from "../domain/denkaufwand.ts";
import type { useChatConversation } from "./use-chat-conversation.ts";
import type { useChatRuntime } from "../application/use-chat-runtime.ts";
import type { useQuellen } from "../application/use-quellen.ts";
import { ChatAppearanceSheet } from "./ChatAppearanceSheet.tsx";
import { ChatRuntimeSheet } from "./ChatRuntimeSheet.tsx";
import { ChatSourcesSheet } from "./ChatSourcesSheet.tsx";

/** Welcher Dialog des Seitenteils offen ist — einer auf einmal. */
export type ChatPanelKind = "none" | "appearance" | "runtime" | "sources";

/**
 * Der Seitenteil der Chat-Fläche: genau ein Dialog, immer an derselben Stelle.
 * Aus der Fläche herausgezogen, weil dort drei Dialoge hintereinander standen; die Fläche
 * bleibt bei ihrem Ablauf, hier steht nur die Auswahl und das Bestücken.
 */
export function ChatPanel(props: {
  kind: ChatPanelKind;
  ports: ChatFrame;
  state: ReturnType<typeof useChatConversation>;
  runtime: ReturnType<typeof useChatRuntime>;
  adapterId: string | null;
  sources: ChatSource[];
  belege: ReturnType<typeof useQuellen>;
  sessionId: string | null;
  onClose(): void;
}) {
  const { kind, ports, state, runtime, adapterId, sources, belege, sessionId, onClose } = props;
  if (kind === "appearance") return <ChatAppearanceSheet appearance={ports.appearance} />;
  if (kind === "runtime") {
    const currentHarness = runtime.infos.find((info) => info.id === adapterId) ?? null;
    return (
      <ChatRuntimeSheet
        display={runtime.display}
        currentPermissionMode={state.session?.permissionMode ?? ports.settings.get().permissionMode}
        permissionModes={currentHarness?.permissionModes ?? []}
        loading={runtime.loading}
        onPermission={(mode) => void ports.conversation.configure({ permissionMode: mode })}
        currentEffort={state.session?.effort ?? null}
        efforts={angebot(currentHarness?.models ?? [], state.effectiveModel ?? state.session?.model ?? null, state.session?.effort ?? null)}
        onEffort={(effort) => void ports.conversation.configure({ effort })}
        onModel={(model) => void ports.conversation.configure({ model })}
        onHandover={(adapter, model) => void ports.conversation.handoverTo(adapter, model)}
      />
    );
  }
  if (kind === "sources") {
    return (
      <ChatSourcesSheet
        sources={sources}
        belege={belege}
        dateiHref={sessionId === null ? undefined : (pfad) => ports.files.hrefFor(sessionId, pfad)}
        onClose={onClose}
      />
    );
  }
  return null;
}
