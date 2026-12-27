/**
 * Chat-Fassade WP2 — öffentliche Tür des PWA-Features `chat`.
 *
 * Konvention wie bei allen PWA-Features (T112.126): `createChatFeature(deps)` baut den
 * `ChatFrame` und liefert `Provider` und `frame`; die Verdrahtung der App setzt den Provider
 * an die Wurzel, die Präsentation liest den Frame über `useChatFrame()`. Kein Feature-Import,
 * kein Modul-Speicher: geteilt werden die bestehenden Bausteine der App (HTTP, Speicher),
 * nicht die Features.
 */
import { h, type ComponentChildren, type VNode } from "preact";
import type { ChatFrame } from "./application/frame.ts";
import { ChatFrameContext } from "./application/frame-context.ts";
import type { ChatDraftStore, ChatProfileClient, ChatStyleStore } from "./application/ports.ts";
import { ChatNotice, ChatSurface } from "./presentation/ChatSurface.tsx";

/** D4: genau ein Parameter, alle Felder Pflicht — die Verdrahtung der App liefert sie. */
export interface ChatFeatureDeps {
  profile: ChatProfileClient;
  draft: ChatDraftStore;
  style: ChatStyleStore;
  openClassic(): void;
}

export interface ChatFeature {
  Provider: (props: { children?: ComponentChildren }) => VNode;
  frame: ChatFrame;
  Surface: typeof ChatSurface;
  Notice: typeof ChatNotice;
}

export function createChatFeature(deps: ChatFeatureDeps): ChatFeature {
  const frame: ChatFrame = {
    profile: deps.profile,
    draft: deps.draft,
    style: deps.style,
    openClassic: deps.openClassic,
  };
  const Provider = ({ children }: { children?: ComponentChildren }) => h(ChatFrameContext.Provider, { value: frame }, children) as VNode;
  return { Provider, frame, Surface: ChatSurface, Notice: ChatNotice };
}

export { ChatNotice, ChatSurface };

export { createChatProfileClient } from "./infrastructure/profile-api.ts";
export { createChatStyleStore, createDraftStore } from "./infrastructure/storage.ts";
