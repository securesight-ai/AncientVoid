import { useCallback, useEffect, useMemo, useRef, useState } from "preact/hooks";
import type { LoopInfo, LoopSpec } from "@ancientvoid/contracts";
import { Button, Card } from "../../../shared/ui/index.ts";
import { useNewSessionFrame } from "../application/frame-context.ts";
import { useNewSessionActions } from "../application/use-new-session-actions.ts";
import { initialAdapter } from "../application/start.ts";
import { startSession } from "../application/submit.ts";
import type { CreatedSession, NewSessionAdapter, NewSessionAttachment, NewSessionHost, NewSessionSelectedSkill, OnboardDraft } from "../application/ports.ts";
import { HarnessFields } from "./HarnessFields.tsx";
import { ProjectColumn } from "./ProjectColumn.tsx";
import { useModelCatalog } from "../application/use-model-catalog.ts";
import { useProjects } from "../application/use-projects.ts";
import { WorkplaceChoice, type WorkplaceMode } from "./WorkplaceChoice.tsx";
import { tNewSession } from "../i18n.ts";

const EMPTY_ONBOARD: OnboardDraft = { values: {}, secret: "" };

export function CreateSession<S extends CreatedSession>({
  adapters: localAdapters,
  hosts,
  onCreated,
}: {
  adapters: NewSessionAdapter[];
  hosts: NewSessionHost[];
  onCreated: (s: S) => void;
}) {
  const frame = useNewSessionFrame();
  const { drafts, intake, kit } = frame;
  const [warm, setWarm] = useState("");
  const { EvoStart, Composer, SkillPicker, LoopPicker, HostScope } = kit;
  // EPIC-P6: a session starts on exactly the chosen host.
  const selfHost = hosts.find((h) => h.self)?.hostId ?? null;
  // T8.4: start where you last started — host, harness, project — and
  // keep an unsent start prompt on this device.
  const last = useMemo(() => drafts.readLast(), []);
  const [host, setHost] = useState<string | null>(last.host && hosts.some((h) => h.hostId === last.host) ? last.host : selfHost);
  const remote = host !== null && host !== selfHost;
  const hub = useNewSessionActions(remote ? host : null);
  const [remoteAdapters, setRemoteAdapters] = useState<NewSessionAdapter[]>([]);
  const adapters = remote ? remoteAdapters : localAdapters;
  useEffect(() => {
    if (!remote) return;
    hub.adapters().then(setRemoteAdapters).catch(() => setRemoteAdapters([]));
  }, [hub, remote]);
  const [adapter, setAdapterState] = useState(initialAdapter(last, adapters));
  // BUG-0105: die Wahl gilt ab dem Klick, nicht erst ab dem Start — ein Remount
  // darf sie nicht auf den zuletzt gestarteten Adapter zurückwerfen.
  const setAdapter = useCallback((id: string) => {
    setAdapterState(id);
    try {
      drafts.writeLast({ ...drafts.readLast(), adapter: id });
    } catch {
      /* Speicher gesperrt/voll: Wahl bleibt Komponentenzustand (Merkung beim Submit). */
    }
  }, []);
  useEffect(() => {
    if (adapters.length > 0 && !adapters.some((a) => a.id === adapter)) setAdapter(adapters[0]!.id);
  }, [adapters]);
  const [loop, setLoop] = useState<LoopSpec | null>(null);
  const [loopInfo, setLoopInfo] = useState<LoopInfo | null>(null);
  const [loopConfirmed, setLoopConfirmed] = useState(false);
  const [onboard, setOnboard] = useState<OnboardDraft>(EMPTY_ONBOARD);
  const [loopReload, setLoopReload] = useState(0);
  const [onboardNote, setOnboardNote] = useState("");
  const loopBlock = kit.loopBlocker(loopInfo, loop, loopConfirmed, onboard);
  // EPIC-P10.5: a video result handed over from the media page.
  const [attachments, setAttachments] = useState<NewSessionAttachment[]>(() => intake.takeHandOver("new"));
  const [prompt, setPromptState] = useState(() => drafts.readPrompt());
  const setPrompt = (p: string) => {
    setPromptState(p);
    drafts.writePrompt(p);
  };
  // AI-P9-2: ein Share aus einer anderen App füllt den Auftrag einmalig
  // vor — ungesendeter eigener Text bleibt, Geteiltes wird angehängt.
  useEffect(() => {
    const shared = intake.takeShareInbox();
    if (!shared) return;
    setPromptState((p) => {
      const next = p ? `${p}\n\n${shared}` : shared;
      drafts.writePrompt(next);
      return next;
    });
  }, []);
  const [error, setError] = useState("");
  const submitting = useRef(false);
  const [busy, setBusy] = useState(false);
  const projectState = useProjects(hub, last.project, setError);
  const { project } = projectState;
  const [skill, setSkill] = useState<NewSessionSelectedSkill | null>(null);
  // EPIC-P38: Arbeitsort — Standard eigener Worktree; „direkt“ nur bewusst gewählt.
  const [workplace, setWorkplace] = useState<WorkplaceMode>("worktree");
  const [confirmDirty, setConfirmDirty] = useState(false);
  const [workplaceBlocked, setWorkplaceBlocked] = useState(false);
  // ADR-0081: parallels Schreiben im Nicht-Git-Ordner ist eine eigene, bewusste Entscheidung.
  const [confirmShared, setConfirmShared] = useState(false);
  useEffect(() => { setConfirmDirty(false); setConfirmShared(false); }, [project, workplace]);
  // ADR-0018: a model picker only where the harness takes one at start,
  // filled from its catalog when it has one, else free text.
  const features = adapters.find((a) => a.id === adapter)?.capabilities.features;
  const modelChoice = features?.modelChoice === "start";
  // ADR-0033: leer = Standard des Hubs (Auto, wo der Harness es kennt).
  const modes = features?.permissionModes ?? [];
  const [mode, setMode] = useState("");
  useEffect(() => setMode(""), [adapter]);
  useEffect(() => setWarm(""), [host, adapter]);
  const catalog = useModelCatalog(hub, adapter, modelChoice);

  // T1.5-10: the last skill/agent chosen FOR THIS PROJECT is always the
  // default (user's own requirement — "so dass man nicht immer auswählen
  // muss aber kann") — reloaded whenever the selected project changes.
  // BUG-0078: only for adapters that support its kind, otherwise the hub
  // would refuse the whole start (the picker stays hidden there).
  useEffect(() => {
    setSkill(kit.rememberedSkill(project, features));
  }, [project, features]);

  // BUG-0105: nur claude/maki sind Factory-Treiber — eine ersetzte Wahl wird
  // gesagt (fail loud), nie still getauscht.
  const [replacedDriver, setReplacedDriver] = useState<string | null>(null);
  useEffect(() => {
    setReplacedDriver(null);
  }, [loop?.id]);
  useEffect(() => {
    if (loop?.id === "securesight-factory" && !["claude", "maki"].includes(adapter)) {
      setReplacedDriver(adapter);
      setAdapter("claude");
    }
  }, [loop?.id, adapter, setAdapter]);

  const submit = async () => {
    if (submitting.current) return;
    submitting.current = true;
    setBusy(true);
    setError("");
    try {
      const started = await startSession(
        frame,
        { api: hub, adapter, project, prompt, loop, loopInfo, onboard, modelChoice, model: catalog.model, skill, mode, workplace, confirmDirty, confirmShared, attachmentIds: attachments.map((a) => a.id) },
        {
          setOnboardNote,
          onboarded: (next) => {
            setLoop(next);
            setOnboard(EMPTY_ONBOARD);
            setLoopReload((n) => n + 1);
          },
        },
      );
      if (!started) return;
      drafts.writePrompt("");
      drafts.writeLast({ host, adapter, project, loop: started.loop });
      intake.consumeSources("new", started.sources);
      onCreated(started.session as S);
    } catch (err) {
      setOnboardNote("");
      setError(err instanceof Error ? err.message : "create failed");
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  };

  return (
    <HostScope hostId={remote ? host : null}>
    {/* BUG-0244: zwei Spalten ab ausreichender Container-Breite (Kachel wie Modal), weniger Scrollen am PC/Tablet. */}
    <Card class="form-grid new-session-form">
      <div class="new-session-col">
      <ProjectColumn hosts={hosts} host={host} setHost={setHost} projects={projectState} />
      </div>
      <div class="new-session-col">
      <LoopPicker hostId={remote ? host : null} value={loop} confirmed={loopConfirmed} onConfirmed={setLoopConfirmed} onChange={(next, info) => { setLoop((current) => kit.applyLoopSpec(current, next)); setLoopInfo(info); setOnboard(EMPTY_ONBOARD); }} onboard={onboard} onOnboard={setOnboard} reload={loopReload} initial={last.loop ?? null} project={project} modelChoice={(agentId: string) => adapters.find((a) => a.id === agentId)?.capabilities.features?.modelChoice === "start"} />
      {(!loop || loop.id === "securesight-factory") && (
        <HarnessFields hub={hub} loop={loop} adapters={adapters} adapter={adapter} replacedDriver={replacedDriver} mode={mode} setMode={setMode} catalog={catalog} onPickModel={setWarm}
          pickAdapter={(id) => { setReplacedDriver(null); setAdapter(id); }} />
      )}
      {warm.startsWith("av-evo/") && warm === catalog.model && <EvoStart key={warm} hostId={remote ? host : null} model={warm} />}
      </div>
      <div class="new-session-span">
      <label>
        {tNewSession("newsession.prompt_optional")}
        <Composer
          value={prompt}
          onChange={setPrompt}
          fieldId="new_prompt"
          placeholder={tNewSession("newsession.example_prompt")}
          adapter={adapter}
          project={project}
          adapterEnhance={adapters.find((a) => a.id === adapter)?.enhance}
          commands={adapters.find((a) => a.id === adapter)?.capabilities.commands}
          commandScope="start"
          onUseRecommendation={setSkill}
          attachments={attachments}
          onAttachmentsChange={setAttachments}
          hostId={host} sourceTarget="new"
          onSubmit={busy || !project || loopBlock ? undefined : () => void submit()}
        />
      </label>
      {!loop && project && (
        <WorkplaceChoice hub={hub} project={project} mode={workplace} onMode={setWorkplace} confirmDirty={confirmDirty} onConfirmDirty={setConfirmDirty} confirmShared={confirmShared} onConfirmShared={setConfirmShared} onBlockedChange={setWorkplaceBlocked} />
      )}
      {error && <div role="alert" style="color: var(--err)">{error}</div>}
      {!loop && <SkillPicker project={project} supported={Boolean(features?.skills || features?.agents)} selection={skill} onChange={setSkill} api={kit.createHttpClient()} />}
      {loopBlock && loop && <div class="loop-block warn" role="alert">{loopBlock}</div>}
      {onboardNote && <div class="dim" role="status">{onboardNote}</div>}
      <Button  aria-busy={busy} onClick={submit} disabled={busy || !project || !!loopBlock || (!loop && workplaceBlocked)} variant="primary" class={busy ? "busy" : undefined}>
        {busy ? "lädt…" : tNewSession("newsession.start")}
      </Button>
      </div>
    </Card>
    </HostScope>
  );
}
