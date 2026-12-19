import { useState } from "preact/hooks";
import { useVaultFrame } from "../application/frame-context.ts";
import { tv } from "../i18n.ts";
import { VaultPane } from "./VaultPane.tsx";

/**
 * EPIC-P74 T74.6: der Notizen-Bereich hat zwei Reiter — die eigenen Notizen
 * (P49) und das angebunde Wissen (Brain). Der Reiter steht in der URL
 * (`#/notizen/wissen`), damit Back und Deep-Link funktionieren (T8.1).
 */
export function VaultTabs({
  initialFile = null,
  initialTab = "notizen",
}: {
  initialFile?: string | null;
  initialTab?: "notizen" | "wissen";
}) {
  const [tab, setTab] = useState<"notizen" | "wissen">(initialTab);
  const vaultFrame = useVaultFrame();
  const { hashes } = vaultFrame;
  const switchTo = (next: "notizen" | "wissen") => {
    if (
      vaultFrame.openContent({
        sessionId: "",
        content: {
          kind: "page",
          page: "vault",
          ...(next === "wissen" ? { vaultTab: "wissen" as const } : {}),
          hash: next === "wissen" ? hashes.vaultKnowledge() : hashes.pageVault(),
        },
      })
    ) {
      return;
    }
    setTab(next);
    location.hash = next === "wissen" ? hashes.vaultKnowledge() : hashes.pageVault();
  };
  return (
    <div class="vault-tabs">
      <nav class="vault-tabbar" role="tablist" aria-label={tv("vault.notes_area")}>
        <button
          type="button"
          role="tab"
          class={`vault-tab${tab === "notizen" ? " active" : ""}`}
          aria-selected={tab === "notizen"}
          onClick={() => switchTo("notizen")}
        >
          {tv("vault.notes")}
        </button>
        <button
          type="button"
          role="tab"
          class={`vault-tab${tab === "wissen" ? " active" : ""}`}
          aria-selected={tab === "wissen"}
          onClick={() => switchTo("wissen")}
        >
          {tv("vault.knowledge")}
        </button>
      </nav>
      {tab === "wissen" ? vaultFrame.renderKnowledge() : <VaultPane {...(initialFile ? { initialFile } : {})} />}
    </div>
  );
}
