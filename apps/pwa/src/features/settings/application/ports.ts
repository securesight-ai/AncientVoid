import type {
  PaketCheck,
  CompactionSettings,
  EndpointEntryView,
  EndpointKind,
  FormatterSettings,
  FormatterView,
  InferenceModelStatus,
  InferenceModelView,
  MainSyncSettings,
  ModelOption,
  PromptEnhancerPreferences,
  PromptEnhancerSettings,
  SessionRulesUpdate,
  SessionRulesView,
  TtsSettingsPatch,
  TtsSettingsView,
  VoidWardenConnectionView,
} from "@ancientvoid/contracts";
import type { Appearance, Theme, ThemeChoice } from "../domain/appearance-math.ts";

/** Port: Settings-HTTP ohne shared/api (T112.72). */
export interface SettingsClient extends ConnectionsClient {
  settings(): Promise<{ gemini: { configured: boolean; model: string } }>;
  setGemini(body: { apiKey?: string | null; model?: string }): Promise<{ gemini: { configured: boolean; model: string } }>;
  inferenceModelStatus(): Promise<InferenceModelStatus>;
  inferenceModelSet(patch: {
    url?: string | null;
    model?: string | null;
    apiKeyFile?: string | null;
  }): Promise<{ inference: InferenceModelView }>;
  promptEnhancerSettings(): Promise<PromptEnhancerPreferences>;
  savePromptEnhancerSettings(body: PromptEnhancerSettings): Promise<PromptEnhancerPreferences>;
  adapterModels(
    id: string,
  ): Promise<{ models: ModelOption[] | null; defaultModel: string | null; customIds?: string[]; catalogError?: string }>;
  mainSyncSettings(): Promise<{
    global: { value: MainSyncSettings; fallback: string };
    projects: { value: Record<string, Partial<MainSyncSettings>>; fallback: string };
  }>;
  saveMainSyncSettings(body: {
    global: MainSyncSettings;
    projects: Record<string, Partial<MainSyncSettings>>;
  }): Promise<{
    global: { value: MainSyncSettings; fallback: string };
    projects: { value: Record<string, Partial<MainSyncSettings>>; fallback: string };
  }>;
  projects(): Promise<{ projects: { name: string; path: string; isGit?: boolean }[] }>;
  compactionSettings(): Promise<CompactionSettings>;
  setCompactionSettings(settings: CompactionSettings): Promise<CompactionSettings>;
  formatters(): Promise<FormatterView>;
  saveFormatters(body: FormatterSettings): Promise<FormatterView>;
  paketModelle(): Promise<string[]>;
  paketCheck(update?: import("@ancientvoid/contracts").PaketCheckUpdate): Promise<PaketCheck | null>;
  sessionRules(): Promise<SessionRulesView>;
  saveSessionRules(body: SessionRulesUpdate): Promise<SessionRulesView>;
  ttsSettings(): Promise<{ tts: TtsSettingsView }>;
  setTtsSettings(patch: TtsSettingsPatch): Promise<{ tts: TtsSettingsView }>;
  push(): Promise<PushStateView>;
  setPushEnabled(enabled: boolean): Promise<{ enabled: boolean; publicKey: string | null }>;
  pushTest(): Promise<{ sent: number; errors: string[] }>;
  webauthnStatus(): Promise<{ registered: boolean }>;
  webauthnRegisterOptions(): Promise<unknown>;
  webauthnRegisterVerify(response: unknown): Promise<{ ok: boolean; credentialId?: string }>;
  currentToken(): string;
}

/** Port: Connections-HTTP. */
interface ConnectionsClient {
  reportChoices(): Promise<import("@ancientvoid/contracts").ReportChoices>;
  selectReport(id: string | null): Promise<{ ok: boolean }>;
  probeReport(): Promise<{ id: string; at: string; httpStatus: number | null }>;
  connections(): Promise<{
    voidwarden: VoidWardenConnectionView[];
    endpoints: EndpointEntryView[];
    forge?: { github?: { tokenFile: string | null; present: boolean } };
  }>;
  addVoidWarden(body: { name: string; endpoint?: string }): Promise<{ connection: VoidWardenConnectionView; token: string }>;
  updateVoidWarden(
    id: string,
    body: { name: string; endpoint?: string; rotate?: boolean },
  ): Promise<{ connection: VoidWardenConnectionView; token?: string }>;
  removeVoidWarden(id: string): Promise<{ ok: boolean }>;
  addEndpoint(body: {
    name: string;
    kind: EndpointKind;
    baseUrl: string;
    apiKey?: string | null;
    models: string[];
  }): Promise<{ endpoint: EndpointEntryView }>;
  updateEndpoint(
    id: string,
    body: {
      name: string;
      kind: EndpointKind;
      baseUrl: string;
      apiKey?: string | null;
      models: string[];
    },
  ): Promise<{ endpoint: EndpointEntryView }>;
  removeEndpoint(id: string): Promise<{ ok: boolean }>;
  probeEndpoint(id: string): Promise<{ endpoint: EndpointEntryView }>;
  connectionSetGitHubToken(token: string): Promise<{ ok: true; tokenFile: string; present: boolean }>;
}

/** T8.3 Push-Zustand (Contract-analog, lokal im Feature). */
export interface PushStateView {
  enabled: boolean;
  publicKey: string | null;
  subscriptions: {
    id: number;
    device: string | null;
    service: string;
    createdAt: string;
    quiet: { from: number; to: number; tzOffsetMinutes: number } | null;
    done: boolean;
    lastOkAt: string | null;
    lastError: string | null;
    lastErrorAt: string | null;
    gone: boolean;
    mine: boolean;
  }[];
}

export interface AppearanceStore {
  getAppearance(): Appearance;
  setAppearance(next: Appearance): Appearance;
  subscribeAppearance(fn: (next: Appearance) => void): () => void;
  previewAppearance(a: Appearance): void;
}

export interface ThemeStore {
  THEME_KEY: string;
  getTheme(): Theme;
  /** Chat-Fassade WP2: gespeichert ist die Vorgabe, nicht das gerade sichtbare Theme. */
  getThemePreference(): ThemeChoice;
  applyThemePreference(choice: ThemeChoice): void;
  applyTheme(theme: Theme): void;
  subscribeTheme(fn: (theme: Theme) => void): () => void;
}

export interface UiShell {
  SCALE_MIN: number;
  SCALE_MAX: number;
  SCALE_STEP: number;
  getScale(): number;
  setScale(scale: number): number;
  subscribeScale(fn: (scale: number) => void): () => void;
  ctxMotionOn(): boolean;
  applyCtxMotion(on: boolean): void;
  depth3dOn(): boolean;
  applyDepth3d(on: boolean): void;
  subscribeDepth3d(fn: (on: boolean) => void): () => void;
  /** EPIC-P128 T128.15: Würfel und Farbverlauf hinter der App. */
  backdropOn(part: "cube" | "gradient"): boolean;
  applyBackdrop(part: "cube" | "gradient", on: boolean): void;
  subscribeBackdrop(fn: () => void): () => void;
  /** EPIC-P128 T128.24: linker Rand blendet sich aus, bis die Maus ihn berührt. */
  edgeHideOn(): boolean;
  applyEdgeHide(on: boolean): void;
  subscribeEdgeHide(fn: () => void): () => void;
  pinchZoomAllowed(): boolean;
  applyPinchZoom(allowed: boolean): void;
}

/** EPIC-P128 T128.13: Kürzel lernen. */
export interface SettingsKeys {
  hintsOn(): boolean;
  applyHints(on: boolean): void;
  speechOn(): boolean;
  applySpeech(on: boolean): void;
  /** Hat dieses Gerät eine Tastatur? Ohne sie entfällt „Kürzel an Knöpfen“. */
  usable(): boolean;
  badges(): "off" | "alt" | "always";
  applyBadges(next: "off" | "alt" | "always"): void;
  /** Der Hinweis, wie er auf diesem Gerät aussähe. */
  example(): { name: string; key: string | null; say: string | null } | null;
  reset(): void;
}

/** Der Anzeigezustand einer Session, wie die Vorschau ihn zeigt — die Regel besitzt session. */
type SettingsDisplayState = "working" | "approval" | "question" | "done" | "error" | "quiet";

export interface SettingsDisplayInput {
  status: string;
  question?: boolean;
  unseen?: boolean;
}

/** Port: Anzeigezustand ohne Feature→session-Import; app/ bindet den Eigentümer. */
export interface SettingsDisplay {
  state(input: SettingsDisplayInput): SettingsDisplayState;
  label(input: SettingsDisplayInput): string;
}

export type SoundCategory = "error" | "action" | "done" | "info";

export interface SoundSettingsState {
  master: boolean;
  categories: Record<SoundCategory, { enabled: boolean; variant: string; volume: number }>;
}

export interface SoundPort {
  SOUND_OPTIONS: Record<SoundCategory, readonly { id: string; label: string }[]>;
  loadSoundSettings(): SoundSettingsState;
  saveSoundSettings(next: SoundSettingsState): void;
  preview(category: SoundCategory, variant: string): void;
}

export interface PushDevicePort {
  pushSupport(): "ok" | "unsupported" | "denied";
  readPrefs(): { quiet: { from: number; to: number } | null; done: boolean };
  writePrefs(p: { quiet: { from: number; to: number } | null; done: boolean }): void;
  subscribeThisDevice(publicKey: string, oldEndpoint?: string): Promise<void>;
  unsubscribeThisDevice(): Promise<void>;
}

export type SttModus = "auto" | "lokal" | "browser";
export interface SttFaehigkeiten {
  lokalVerfuegbar: boolean;
  aufnahmeMoeglich: boolean;
  browserFaehig: boolean;
}

export interface SttPort {
  liesstModus(): SttModus;
  setzeModus(m: SttModus): SttModus;
  subscribeSttModus(fn: () => void): () => void;
  waehlePfad(modus: SttModus, f: SttFaehigkeiten): "lokal" | "browser" | "kein";
  grund(modus: SttModus, f: SttFaehigkeiten): string;
  modusHinweis(modus: SttModus, f: SttFaehigkeiten, engine?: string): string;
  recordingSupported(): boolean;
  speechRecognitionSupported(): boolean;
  sttStatus(): Promise<{ available: boolean; engine?: string }>;
}

export interface CopyPort {
  copyText(text: string): Promise<boolean>;
}

export type OrientationTarget = "any" | "portrait" | "landscape" | "portrait-primary" | "landscape-primary";

/** Ausgang einer Ausrichtungs-Sperre, wie der Bericht ihn nennt. */
export type OrientationReportHow = "gelockt" | "entsperrt" | "abgewiesen" | "keine-api" | "nicht-versucht";

/** Wie das Geraet gerade laeuft, wie die Diagnose es erhebt. */
type DeviceDisplayMode = "installiert (eigenes Fenster)" | "Browser-Tab" | "unbekannt";

interface DeviceStatusView {
  displayMode: DeviceDisplayMode;
  windowOrientation: string;
  windowAngle: number | null;
  landscape: boolean;
  manifestOrientation: string;
  manifestCaches: string[];
  swCache: string | null;
}

export interface DevicePort {
  gatherDeviceStatus(): Promise<DeviceStatusView>;
  deviceStatusLines(status: DeviceStatusView): string[];
  sendOrientationReport(how: OrientationReportHow, detail: string, status?: DeviceStatusView): Promise<boolean>;
  lockOrientation(target: OrientationTarget): Promise<{ ok: boolean; detail: string; how: OrientationReportHow }>;
}

export type TtsStatus = {
  available: boolean;
  engine?: string;
  language?: "de" | "en";
  reason?: string;
  checkedMsAgo?: number;
};

export interface TtsPort {
  checkedAgo(ms: number): { key: "tts.checked_ago_sec" | "tts.checked_ago_min"; n: number };
  refreshTtsStatus(): Promise<TtsStatus>;
  ttsPlayer: {
    speak(text: string): Promise<{ stop(): void; ended: Promise<"finished" | "stopped"> }>;
    stop(): void;
  };
}

// Kopie aus app/windows/protocol.ts (EPIC-P112 T112.146): Fensterziel, wie die Fensterliste es fuehrt.
export type SettingsWindowTarget =
  | { kind: "session"; sessionId: string; hostId?: string }
  | { kind: "changes" | "files" | "report" | "forge" | "search" | "environment"; sessionId: string; hostId?: string }
  | { kind: "queue" }
  | { kind: "nyx" }
  | { kind: "chat" }
  | { kind: "tool"; page: "settings" | "media" | "analyse" | "pc" | "status" | "vault" | "swarms" | "fabric" | "automationen" | "statistics" | "terminal" | "releasenotes" | "pentest" | "mockups" | "netz" }
  | { kind: "graph"; sessionId: string; hostId?: string }
  | { kind: "file"; sessionId?: string; project?: string; path: string; hostId?: string }
  | { kind: "vault"; path?: string }
  | { kind: "browser"; sessionId: string; hostId?: string }
  | { kind: "device" }
  | { kind: "filetree" }
  | { kind: "app"; appId: string };

/** Gerät-Preset (strukturell, ohne infrastructure-Import). */
export interface DevicePresetView {
  version: 1;
  windows?: { target: SettingsWindowTarget; geometry: { left: number; top: number; width: number; height: number } }[];
  theme: "dark" | "light";
  appearance: import("../domain/appearance-math.ts").Appearance;
  codeScale: number;
  density: "comfortable" | "compact";
  chatWidth: "full" | "readable";
  surface: string | null;
  border: number;
  radius: number;
  background: string | null;
  layout: {
    kind: "1" | "2v" | "3v" | "2h" | "1+2" | "2x2";
    col: number;
    row: number;
    col2: number;
    window: { left: number; top: number; width: number; height: number };
  };
}

export interface PresetPort {
  defaultPreset(): DevicePresetView;
  getPreset(): DevicePresetView;
  parsePreset(raw: string): DevicePresetView;
  setPreset(p: DevicePresetView): void;
  subscribePreset(fn: () => void): () => void;
}
