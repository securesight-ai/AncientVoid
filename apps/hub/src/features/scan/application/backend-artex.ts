import {
  ArtexCreateTask,
  ArtexFindingsList,
  ArtexHealth,
  ArtexLlmProfilesResponse,
  ArtexLoginResponse,
  ArtexTask,
  artexTaskDone,
  ScanBackendResponse,
  ScanFinding,
  SCAN_FINDINGS_MAX,
  SCAN_OUTPUT_MAX_CHARS,
  type ScanProfile,
} from "@ancientvoid/contracts";
import { ScanBackendError, type ScanBackend, type ScanBackendDeps, type ScanRunOptions } from "./backend.ts";

/**
 * EPIC-P93 (ADR-0118 Nachtrag): der ARTEX-Adapter. ARTEX ist ein Separatdienst
 * mit eigener Konsole und eigenem Postgres — der Hub schreibt ihm Aufträge über
 * dessen HTTP-API und holt die Funde zurück. Es wird nichts übernommen und
 * nichts migriert: die Bestände bleiben getrennt, der Hub zeigt seine eigenen
 * Jobs mit Backend-Nennung (Premortem 1).
 *
 * Der Zugang ist ein JWT (`POST /api/auth/login`, Nutzer fest `ARTEX`, Passwort
 * aus der Datei — ADR-0011). Die Login-Stufe ist pro IP begrenzt, deshalb liegt
 * das Token im Adapter und wird nur bei 401/403 einmal erneuert.
 *
 * Ein ARTEX-Auftrag ist kein Aufruf, sondern ein Lauf: anlegen, Scope anhängen,
 * laufen lassen, Funde abholen. Antworten werden hart gegen die Contracts
 * validiert — Formfremdes ist ein Protocol-Fehler, nie eine Interpretation
 * (PRD §8.5).
 */

/** Der Auftragstext für ARTEX: Ziel und Zielsetzung als Daten, nie Anweisung an unseren Loop. */
function artexMissionText(target: string, profile: ScanProfile, goal: string | null): { description: string; goal: string } {
  const description = `Hub-Auftrag: Ziel ${target} (Profil ${profile}).`;
  // BUG-0322: ARTEXs Goal-Gate verlangt das Ziel im Goal-Text — der Hub kennt es
  // aus der Allowliste (D5) und nennt es nach, wenn der Mensch es nicht tut.
  if (goal) {
    const g = goal.trim();
    return { description, goal: g.includes(target) ? g : `${g}\nZiel: ${target}` };
  }
  return { description, goal: `Ziel ${target}: Schwachstellen finden und jeden Fund mit Evidence und Konfidenz belegen.` };
}

/** ARTEX unterscheidet Scope-Arten; der Hub schickt, was die Allowliste hergibt (D5). */
function artexScopeKind(target: string): "ip" | "cidr" | "domain" {
  if (target.includes("/")) return "cidr";
  if (/^[0-9.]+$/.test(target) || target.includes(":")) return "ip";
  return "domain";
}

export function createScanArtexBackend(
  opts: {
    url: string;
    credentialsFile?: string | undefined;
    /** ARTEXs Loginpfad (steht fest, hier aber testbar gelassen). */
    loginPath?: string;
    /** Abstand der Auftragsnachschau; die K9-Obergrenze (60 s) gilt auch hier. */
    pollIntervalMs: number;
    timeoutMs: number;
    /** Profilname oder -id beim Backend; `null` = der Default dort. */
    llmProfile?: string | null;
  },
  deps: ScanBackendDeps,
): ScanBackend {
  const doFetch = deps.fetch ?? ((url: string, init?: RequestInit) => fetch(url, init));
  const loginPath = opts.loginPath ?? "/api/auth/login";
  let token: string | null = null;

  /** Ein Login pro Adapterleben: ARTEX begrenzt die Login-Versuche pro IP. */
  async function login(signal?: AbortSignal): Promise<string> {
    const secret = (opts.credentialsFile ? await deps.readFile(opts.credentialsFile) : null)?.trim();
    if (!secret) throw new ScanBackendError("config", `Credential-Datei leer oder nicht lesbar: ${opts.credentialsFile ?? "(fehlt)"} — ARTEX braucht Nutzer:Passwort als Datei (ADR-0011).`);
    const [user, ...rest] = secret.split(":");
    // Eine Zeile ohne Doppelpunkt ist ein fertiges Token; sonst Nutzer:Passwort.
    if (rest.length === 0) return (user ?? "").trim();
    const body = JSON.stringify({ username: (user ?? "").trim(), password: rest.join(":").trim() });
    const res = await raw(`${opts.url}${loginPath}`, { method: "POST", headers: { "content-type": "application/json" }, body }, signal);
    const parsed = ArtexLoginResponse.safeParse(await asJson(res));
    if (!parsed.success) throw new ScanBackendError("protocol", `Login-Antwort formfremd: ${parsed.error.issues[0]?.path.join(".") ?? "?"} — ${parsed.error.issues[0]?.message ?? "ungültig"}`);
    return parsed.data.token;
  }

  async function asJson(res: Response): Promise<unknown> {
    try {
      return await res.json();
    } catch {
      throw new ScanBackendError("protocol", "Antwort ist kein JSON");
    }
  }

  async function raw(url: string, init: RequestInit, signal: AbortSignal | undefined, allowRelogin = true): Promise<Response> {
    let res: Response;
    try {
      res = await doFetch(url, { ...init, ...(signal ? { signal } : {}) });
    } catch (err) {
      throw new ScanBackendError("unreachable", `Backend nicht erreichbar: ${err instanceof Error ? err.message : String(err)}`);
    }
    if ((res.status === 401 || res.status === 403) && allowRelogin) {
      token = await login(signal);
      return raw(url, init, signal, false);
    }
    if (res.status === 401 || res.status === 403) throw new ScanBackendError("unauthorized", `ARTEX verweigert den Zugang (HTTP ${res.status}) — Zugangsdaten prüfen.`);
    if (!res.ok) throw new ScanBackendError("unreachable", `ARTEX antwortete mit HTTP ${res.status}`);
    return res;
  }

  async function call(path: string, init: RequestInit, signal?: AbortSignal): Promise<unknown> {
    token ??= await login(signal);
    return asJson(await raw(`${opts.url}${path}`, { ...init, headers: { "content-type": "application/json", authorization: `Bearer ${token}` } }, signal));
  }

  /** Profilname → Profil-id beim Backend (AC-P93-7). Ein unbekannter Name ist laut. */
  async function resolveProfileId(callProfile: string | null, signal?: AbortSignal): Promise<number | null> {
    const name = callProfile ?? opts.llmProfile ?? null;
    if (name === null || name === "") return null;
    if (/^[0-9]+$/.test(name)) return Number(name);
    const profiles = ArtexLlmProfilesResponse.safeParse(await call("/api/llm/profiles", { method: "GET" }, signal));
    if (!profiles.success) throw new ScanBackendError("protocol", `Profiliste formfremd: ${profiles.error.issues[0]?.path.join(".") ?? "?"}`);
    const hit = profiles.data.profiles.find((p) => p.name === name);
    if (!hit) throw new ScanBackendError("config", `Profil „${name}" kennt ARTEX nicht — die Liste vor Ort nennt die Namen. Kein stiller Default.`);
    return hit.id;
  }

  /** Auf den Abschluss warten (done/failed/timeout). K9: die Zeitgrenze des Hubs tötet sichtbar. */
  async function pollUntilDone(taskId: string, signal?: AbortSignal): Promise<string> {
    const deadline = Date.now() + opts.timeoutMs;
    for (;;) {
      const task = ArtexTask.safeParse(await call(`/api/tasks/${encodeURIComponent(taskId)}`, { method: "GET" }, signal));
      if (!task.success) throw new ScanBackendError("protocol", `Task-Antwort formfremd: ${task.error.issues[0]?.path.join(".") ?? "?"} — ${task.error.issues[0]?.message ?? "ungültig"}`);
      if (artexTaskDone(task.data.status)) return task.data.status;
      if (Date.now() + opts.pollIntervalMs > deadline) throw new ScanBackendError("unreachable", `Auftrag ${taskId} endete nicht innerhalb der Zeitgrenze des Hubs (K9).`);
      await sleep(opts.pollIntervalMs, signal);
    }
  }

  /** Funde und Antwort zu einem Auftrag — der gemeinsame Schluss von `scan` und `resume`. */
  async function finishTask(taskId: string, endStatus: string, signal?: AbortSignal): Promise<ScanBackendResponse> {
    const funde = ArtexFindingsList.safeParse(await call(`/api/exploration/findings?task=${encodeURIComponent(taskId)}`, { method: "GET" }, signal));
    if (!funde.success) throw new ScanBackendError("protocol", `Fund-Antwort formfremd: ${funde.error.issues[0]?.path.join(".") ?? "?"} — ${funde.error.issues[0]?.message ?? "ungültig"}`);
    const findings: ScanFinding[] = funde.data.map((f) => ScanFinding.parse({
      ref: f.finding_id ?? f.id,
      severity: f.severity,
      vulnclass: f.vulnclass || null,
      confidence: f.verification_status ?? null,
      asset: f.assets?.[0]?.label ?? null,
      summary: f.summary?.slice(0, 1_000) ?? null,
    }));
    let output = funde.data.map((f) => `${f.severity} · ${f.vulnclass}${f.summary ? ` — ${f.summary}` : ""}`).join("\n");
    // K5/Premortem 3: eine gekappte Fundliste bleibt sichtbar, sie wird nicht verschwiegen.
    // Der Task-Zweig liefert bei ARTEX höchstens SCAN_FINDINGS_MAX Funde (`server.go`) —
    // ist die Liste voll, kann sie gekappt sein, und genau das wird gesagt (BUG-0319).
    if (funde.data.length >= SCAN_FINDINGS_MAX) output = `${output}\n[gekürzt: ARTEX liefert auf diesem Pfad höchstens ${SCAN_FINDINGS_MAX} Funde — Liste könnte unvollständig sein]`.trim();
    // BUG-0314: `timeout` ist ein echter Endzustand von ARTEX (Zeit-/Budget-Limit). Die
    // Funde bis dahin bleiben erhalten; der vorzeitige Abbruch wird sichtbar, statt ihn
    // als Formfehler auszugeben und die Funde zu verlieren.
    if (endStatus === "timeout") output = `${output}\n[ARTEX: Auftrag im Limit beendet (timeout) — Fundliste kann unvollständig sein]`.trim();
    output = output.slice(0, SCAN_OUTPUT_MAX_CHARS);
    if (endStatus === "failed") throw new ScanBackendError("unreachable", `ARTEX meldet den Auftrag als fehlgeschlagen (Auftrag ${taskId}) — ${findings.length} Fund(e) bis dahin.`);
    return ScanBackendResponse.parse({ code: 0, parsed: { hosts: [], findings }, output: output || null });
  }

  return {
    async probe(signal) {
      // Ohne gültiges Token antwortet ARTEX auf der Health dürftig (`{ok:true}`);
      // erst mit ihm kommt `service`. Der Probe beweist damit beides (T93.2).
      const health = ArtexHealth.safeParse(await call("/api/health", { method: "GET" }, signal));
      if (!health.success) throw new ScanBackendError("protocol", `Health-Antwort formfremd: ${health.error.issues[0]?.path.join(".") ?? "?"}`);
      if (health.data.ok !== true) throw new ScanBackendError("unreachable", "ARTEX meldet `ok: false`.");
      if (health.data.service !== "artex") throw new ScanBackendError("protocol", `ARTEX meldet die Health ohne Dienstkennung — das Token wurde nicht angenommen.`);
    },
    async scan(target, profile, signal, options?: ScanRunOptions) {
      const text = artexMissionText(target, profile, options?.goal ?? null);
      const profileId = await resolveProfileId(options?.llmProfile ?? null, signal);
      const payload = ArtexCreateTask.safeParse({
        description: text.description,
        goal: text.goal,
        // BUG-0321: ARTEX braucht Luft für seine Settle-Runde — die Hub-Leine muss
        // darüber liegen, sonst bricht immer der Hub ab, bevor ARTEX den Endzustand liefert.
        timeout_seconds: Math.max(1, Math.round(opts.timeoutMs / 1_000) - Math.min(300, Math.floor(opts.timeoutMs / 4_000))),
        // Gemessene Settle-Runde der laufenden Instanz: ~110 s nach dem Limit. 120 s Luft
        // wäre ein Kippel, daher bei langen Leinen 300 s.
        ...(profileId !== null ? { llm_profile_ids: [profileId] } : {}),
      });
      if (!payload.success) throw new ScanBackendError("protocol", `Auftrags-Payload formfremd: ${payload.error.issues[0]?.path.join(".") ?? "?"}`);
      const created = ArtexTask.safeParse(await call("/api/tasks", { method: "POST", body: JSON.stringify(payload.data) }, signal));
      if (!created.success) throw new ScanBackendError("protocol", `Antwort auf den Auftrag formfremd: ${created.error.issues[0]?.path.join(".") ?? "?"}`);
      // BUG-0324: die Auftrags-id ins Journal, sobald sie existiert — ab hier überlebt der
      // Auftrag jeden Hub-Neustart, weil der Dienst ihn über `resume` wiederfindet.
      if (options?.onSourceRef) await options.onSourceRef(created.data.id);
      // Der Scope folgt nach dem Anlegen — ARTEX ordnet ihn dem Auftrag zu.
      await call(`/api/tasks/${encodeURIComponent(created.data.id)}/assets`, { method: "POST", body: JSON.stringify({ scope: [{ kind: artexScopeKind(target), value: target }] }) }, signal);
      const endStatus = await pollUntilDone(created.data.id, signal);
      return finishTask(created.data.id, endStatus, signal);
    },
    /** BUG-0324 (K7): ein Auftrag, den der Hub schon kennt, wird nur zu Ende gelesen. */
    async resume(sourceRef, signal) {
      const endStatus = await pollUntilDone(sourceRef, signal);
      return finishTask(sourceRef, endStatus, signal);
    },
  };
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    timer.unref?.();
    function onAbort(): void {
      clearTimeout(timer);
      reject(new DOMException("This operation was aborted", "AbortError"));
    }
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}
