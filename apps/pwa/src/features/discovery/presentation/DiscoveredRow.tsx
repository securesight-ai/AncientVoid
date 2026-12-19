import { t } from "../../../shared/i18n/index.ts";
import { useState } from "preact/hooks";
import { useDiscoveryFrame } from "../application/frame-context.ts";
import type { DiscoveredSession } from "../application/ports.ts";
import { discoveryState, type DiscoveryState } from "../domain/groups.ts";
import { discoveryHeading, observedAgo } from "../domain/observed.ts";
import { Button } from "../../../shared/ui/index.ts";
import { tDiscovery } from "../i18n.ts";

/** Harnesses that can continue a session as a copy with its own id (`--fork-session`, `--fork`). */
const COPY_CAPABLE = new Set(["claude", "pi"]);

/** Etikett der Signalkante — der Zustand steht immer als Text, nie nur als Farbe. */
const STATE_LABEL: Record<DiscoveryState, string> = {
  live: "läuft gerade woanders",
  hub: "Im Hub",
  resumable: "fortsetzbar",
  observed: "nur beobachtet",
  unknown: tDiscovery("discovery.unknown_format"),
};

export function DiscoveredRow({
  item,
  onOpen,
  onAdopt,
  onMirror,
}: {
  item: DiscoveredSession;
  onOpen: (id: string) => void;
  onAdopt?: (item: DiscoveredSession, asCopy: boolean) => void;
  onMirror?: (item: DiscoveredSession) => void;
}) {
  const discoveryFrame = useDiscoveryFrame();
  const unknown = item.status === "unsupported-format";
  const state = discoveryState(item);
  const heading = discoveryHeading(item);
  const id = item.nativeSessionId ?? item.hubSessionId ?? "";
  const [copied, setCopied] = useState(false);
  const copyId = () => {
    void discoveryFrame.copy
      .copyId(id)
      .then((ok) => {
        if (!ok) return;
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      });
  };
  // Titel 2 / Vorschau 2 / Meta 1 / Aktionen 1 — fehlende Teile behalten ihren Platz (CSS), damit alle Karten gleich hoch sind.
  const body = (
    <>
      <div class="discovery-head">
        <span class={`discovery-state state-${state}`}>{STATE_LABEL[state]}</span>
        <strong class={heading.untitled ? "discovery-title dim" : "discovery-title"}>{heading.text}</strong>
      </div>
      <div class="discovery-preview dim">{item.preview && item.preview !== item.title ? item.preview : ""}</div>
      <div class="discovery-meta dim">
        <span>{item.adapter}</span>
        <span>{observedAgo(item.observedAt)}</span>
        <span>{item.hubSessionId ? "Hub" : "extern · nur beobachtet"}</span>
        {item.worktree && (
          <span title={tDiscovery("discovery.ran_worktree")}>
            {t("common.worktree")} {item.worktree.slice(0, 12)}
          </span>
        )}
        {item.parentSessionId && (
          <span>
            {tDiscovery("discovery.subagent_of")} {item.parentSessionId.slice(0, 8)}
          </span>
        )}
      </div>
    </>
  );
  const copyCapable = COPY_CAPABLE.has(item.adapter);
  // A live session of a harness that cannot fork would have two writers: wait until it is closed over there.
  const blockedByLive = Boolean(item.live) && !copyCapable;
  const canContinue = Boolean(onAdopt && item.nativeSessionId && !unknown && !blockedByLive && !item.unsupportedResume);
  const hint =
    item.unsupportedResume && !unknown
      ? `Nur beobachtet — Fortsetzen ist für ${item.adapter} nicht belegt (ADR-0036).`
      : blockedByLive && onAdopt && !unknown
        ? "Läuft gerade woanders — dieser Harness kann keine Kopie fortsetzen. Erst dort beenden, dann hier fortsetzen."
        : "";
  return (
    <div class={`card discovery-card state-${state}`} data-testid="discovered-row">
      {item.hubSessionId ? (
        <button class="session-open" type="button" onClick={() => onOpen(item.hubSessionId!)}>
          {body}
        </button>
      ) : (
        <div class="session-open">{body}</div>
      )}
      <div class="discovery-actions">
        {!item.hubSessionId && canContinue && (
          <>
            {/* A transcript another process is writing right now is never shared: the copy has its own id. */}
            <Button
              onClick={() => onAdopt!(item, Boolean(item.live) && copyCapable)}
              title={
                item.live
                  ? "Läuft gerade woanders — der Hub setzt eine Kopie mit eigener ID fort, das Original bleibt unberührt"
                  : "Session in den Hub übernehmen und fortsetzen"
              }
            >
              {item.live ? "Als Kopie fortsetzen" : "Fortsetzen"}
            </Button>
            {!item.live && copyCapable && (
              <Button onClick={() => onAdopt!(item, true)} title={tDiscovery("discovery.own_copy")} class="subtle">
                {tDiscovery("discovery.as_copy")}
              </Button>
            )}
          </>
        )}
        {!item.hubSessionId && onMirror && item.nativeSessionId && !unknown && (
          <Button onClick={() => onMirror(item)} title={tDiscovery("discovery.mirror_history")}>
            {tDiscovery("discovery.mirror")}
          </Button>
        )}
        {hint && !item.hubSessionId && (
          <span class="dim discovery-hint" title={hint}>
            {hint}
          </span>
        )}
        <details class="card-menu">
          <summary aria-label={tDiscovery("discovery.more_details")}>⋯</summary>
          <div class="card-menu-body">
            <div class="card-menu-row">
              <span class="dim">{tDiscovery("discovery.id")}</span>
              <span class="mono discovery-id">{id || "—"}</span>
            </div>
            <div class="card-menu-row">
              <span class="dim">{t("status.harness")}</span>
              <span>{item.harness}</span>
            </div>
            {item.fork && (
              <div class="card-menu-row">
                <span class="dim">{tDiscovery("discovery.type")}</span>
                <span>{tDiscovery("discovery.fork")}</span>
              </div>
            )}
            <Button disabled={!id} onClick={copyId} class="subtle">
              {copied ? "Kopiert" : "ID kopieren"}
            </Button>
          </div>
        </details>
      </div>
    </div>
  );
}
