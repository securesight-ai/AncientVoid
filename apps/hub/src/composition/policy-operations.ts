import { isLoopAdapter, LOOP_ARG, type PolicyOperation } from "@ancientvoid/contracts";

/**
 * T7.4: every API route maps to one policy operation; the decision comes
 * from the shared table (contracts/approvals/policy.ts). `deny` ends here
 * with 403; `approve` is left to the route (it files an approval instead
 * of acting). Unmapped writes count as deny for agents — fail closed.
 */
export function operationOf(method: string, url: string, body: unknown): PolicyOperation | null {
  const path = url.split("?")[0] ?? url;
  // Asking and polling alike: the bridge's own route, nobody else's.
  if (/^\/api\/sessions\/[^/]+\/tool-permissions/.test(path)) return "tools.ask";
  // Chat-Fassade WP1: das Chat-Profil ist reine Lektüre — dieselbe Lese-Operation wie die
  // Übersicht (Mensch,Flotte und Agenten dürfen lesen; geschrieben wird hier nichts).
  if (path === "/api/chat/profile" || path === "/api/chat/startups") return "read";
  if (path.startsWith("/api/chat/engines")) return method === "POST" ? "engine.start" : "read";
  // T8.4: drafts are a person's, reading included.
  if (/^\/api\/sessions\/[^/]+\/draft$/.test(path)) return "drafts.write";
  // EPIC-P11: the companion's long poll is a GET, but not a read.
  if (path.startsWith("/api/desktop/companion/")) return "desktop.companion";
  // EPIC-P49 (ADR-0063 §4): Der Vault ist eine Menschenfläche — auch das Lesen
  // ist keine allgemeine Lese-Operation, sondern settings.manage (Agenten: deny).
  if (path.startsWith("/api/vault")) return "settings.manage";
  // EPIC-P110 (ADR-0154 §2): Die Datenorte stammen aus dem Vault-SSOT — Pfade, Zugriffswege und
  // Warum-Notizen sind Menschenfläche (Muster Vault); Lesen ist settings.manage (Agenten: deny).
  if (path.startsWith("/api/netz/datenorte") || path.startsWith("/api/netz/traum") || path.startsWith("/api/netz/traeume")) return "settings.manage";
  // EPIC-P125 (ADR-0167): Die Einträge des Starters sind eine Menschenfläche — Lesen ist keine
  // allgemeine Lese-Operation (Muster Vault); starten nur der Mensch.
  if (path.startsWith("/api/apps/desktop") || path.startsWith("/api/apps/studio/")) return method === "POST" ? "apps.start" : "apps.read";
  // Verbindungs-Registry (VoidWarden-Tokens, Endpoint-Schlüssel-Hinweise):
  // ebenfalls eine Menschenfläche — Lesen wie Schreiben (Muster Vault).
  if (path.startsWith("/api/connections")) return "settings.manage";
  // EPIC-P114 T114.8: Skill-Vorschläge sind eine Menschenfläche — Lesen wie Ablehnen (Muster Vault).
  // Die Befehle stammen aus den Journalen, die Ablehnung ist die Entscheidung eines Menschen.
  if (path.startsWith("/api/skills/suggestions")) return "settings.manage";
  // EPIC-P74 (ADR-0096 + Nachtrag T74.7): Verwaltung der Quellen (Geheimnisse,
  // fremder Text) bleibt Menschenfläche; Befragen (Liste/Prüfen/Suchen/Lesen/
  // Graph) dürfen Agenten über die gateway-mcp-Meta-Tools (knowledge.read).
  // Schreiben ist immer eine Freigabe (knowledge.add) — auch für Menschen (§3.6).
  if (path.startsWith("/api/knowledge")) {
    if (/^\/api\/knowledge\/sources\/[^/]+\/(probe|search|read|graph)$/.test(path)) return "knowledge.read";
    if (/^\/api\/knowledge\/sources\/[^/]+\/add$/.test(path)) return "knowledge.add";
    if (path === "/api/knowledge/sources" && (method === "GET" || method === "HEAD")) return "knowledge.read";
    return "settings.manage";
  }
  // EPIC-P80 (ADR-0118): Pentest — lesen wie das generische read der Fläche;
  // der Scan selbst ist die Tat (Policy-Tabelle: Agent erfragt, Mensch/Fleet tun).
  if (path === "/api/pentest/scan" && method === "POST") return "scan.run";
  if (path.startsWith("/api/pentest/")) return "scan.read";
  // EPIC-P40/EPIC-P60 (ADR-0064 §4, ADR-0077), EPIC-P83 (ADR-0123): Swarms steuern nur Menschen;
  // Lesen ist eine eigene Operation mit dem Allow-Set des bisherigen generischen `read`.
  if (path.startsWith("/api/swarms")) return method === "GET" || method === "HEAD" ? "swarm.read" : "swarm.manage";
  // EPIC-P96 T96.11: Fabric-Observability — Lesen breit, Stop/Resume/Cancel nur Mensch.
  // T96.14: Anlegen (`POST /api/fabric/projects`) ist eine eigene Operation, ebenfalls nur Mensch.
  if (path.startsWith("/api/fabric")) {
    if (method === "GET" || method === "HEAD") return "fabric.read";
    return method === "POST" && path.replace(/\/+$/, "") === "/api/fabric/projects" ? "fabric.create" : "fabric.control";
  }

  // EPIC-P75 (ADR-0097): Sprachausgabe — Status wie Synthese sind die Fläche
  // eines Menschen; Agenten/Flotte/Displays beschallen den Dienst nicht.
  if (path === "/api/tts") return "voice.speak";
  if (method === "PUT" && path === "/api/code/file") return "files.writeWorkspace";
  // Formatieren gehört zum Bearbeiten: es kann ein Werkzeug des freigegebenen Projekts starten, also nur der Mensch.
  if (path === "/api/code/format") return "files.writeWorkspace";
  if (/^\/api\/sessions\/[^/]+\/(evaluation|focus)$/.test(path)) return "settings.manage";
  if (path === "/api/evaluation/runs") return "settings.manage";
  // EPIC-P99 (ADR-0144): Entwürfe ansehen ist `read`; eine Entscheidung festhalten ist Menschensache.
  if (/^\/api\/mockups\/[^/]+\/decision$/.test(path)) return "settings.manage";
  if (method === "GET" || method === "HEAD") return "read";
  if ((path === "/api/stt" || path === "/api/stt/stream-ticket") && method === "POST") return "voice.transcribe";
  // ADR-0195: eine Erkennung laden oder löschen belegt Gigabytes auf diesem Rechner, das entscheidet ein Mensch.
  if (path.startsWith("/api/stt/engine")) return "settings.manage";
  if (path.startsWith("/api/media/")) return "media.analyze";
  if (path.startsWith("/api/desktop/")) return "desktop.act";
  // T9.3: planning is reading; executing runs every step through the real
  // route with the caller's own token — that route's policy decides.
  if (path.startsWith("/api/commands/")) return "read";
  if (/^\/api\/sessions\/[^/]+\/actions\/[^/]+$/.test(path) || /^\/api\/sessions\/[^/]+\/actions\/runs\/[^/]+\/stop$/.test(path)) return "actions.run";
  // EPIC-P126 (ADR-0168): freie Shell, getippt von einem Menschen — eigene Operation, nur Mensch.
  if (/^\/api\/sessions\/[^/]+\/shell$/.test(path)) return "shell.run";
  if (/^\/api\/loops\/[^/]+\/onboard$/.test(path)) return "loops.onboard";
  // ADR-0043: Factory-Lauf starten/steuern — Außenwirkung, nur Menschen (Policy-Tabelle).
  if (path === "/api/factory/start") return "factory.start";
  if (/^\/api\/factory\/[^/]+\/command$/.test(path)) return "factory.control";
  if (path === "/api/sessions") return startsLoop(body) ? "loops.start" : "sessions.create";
  if (/^\/api\/sessions\/[^/]+\/steer$/.test(path)) {
    const kind = (body as { kind?: unknown } | undefined)?.kind;
    return kind === "resume" ? "sessions.resume" : kind === "park" ? "sessions.park" : kind === "stop" ? "sessions.stop" : "sessions.prompt";
  }
  if (/^\/api\/sessions\/[^/]+\/resume$/.test(path)) return "sessions.resume";
  // EPIC-P117 (ADR-0155 §3 „Rollen"): Vorschau der Zweitmeinung sehen Mensch und Fleet, senden nur der Mensch.
  if (/^\/api\/sessions\/[^/]+\/second-opinion\/[^/]+\/abort$/.test(path)) return "sessions.second_opinion.abort";
  if (/^\/api\/sessions\/[^/]+\/second-opinion\/preview$/.test(path)) return "sessions.second_opinion.preview";
  if (/^\/api\/sessions\/[^/]+\/second-opinion$/.test(path)) return "sessions.second_opinion.send";
  // EPIC-P15/ADR-0085: die eigene Warteschlange ändern — Text, Stelle, streichen,
  // sofort senden. Ohne Mapping galt der Fail-closed-Fallback und die Flotte war
  // draußen (Nutzerfund 23.11.2026: „editieren und löschen geht nicht“).
  if (/^\/api\/sessions\/[^/]+\/queue(\/[^/]+(\/send)?)?$/.test(path)) return "sessions.queue";
  // ADR-0174: Plan und Checkpoint sind wie die Aktivität Meldungen der Session über ihre eigene Arbeit. ADR-0193: `nearby` fragt nur für sie.
  if (/^\/api\/sessions\/[^/]+\/(activity|plan|checkpoint|access-proposal|nearby)$/.test(path)) return "sessions.activity";
  if (/^\/api\/sessions\/[^/]+\/stop$/.test(path)) return "sessions.stop";
  if (/^\/api\/sessions\/[^/]+\/budget$/.test(path)) return "sessions.budget";
  if (/^\/api\/sessions\/[^/]+\/apply$/.test(path)) return "sessions.apply";
  if (method === "DELETE" && /^\/api\/sessions\/[^/]+$/.test(path)) return "sessions.archive";
  if (/^\/api\/sessions\/[^/]+\/(archive|meta)$/.test(path)) return "sessions.archive";
  // ADR-0162: ein Agent erreicht die Route (approve) und wird dort abgewiesen — der Versuch kommt ins Journal.
  if (method === "POST" && /^\/api\/sessions\/[^/]+\/done$/.test(path)) return "sessions.done";
  // EPIC-P29 T29.6: Workspace-Retry führt genehmigte argv erneut aus —
  // nur ein Mensch (ADR-0051 §3); Preview-Ticket ebenso an die Person gebunden.
  if (/^\/api\/sessions\/[^/]+\/workspace\/retry$/.test(path)) return "workspace.retry";
  // EPIC-P67 T67.6: Main-Sync an einer Session anwenden (Mensch + Agent, Policy-Tabelle).
  if (/^\/api\/sessions\/[^/]+\/main-sync$/.test(path) && method !== "GET" && method !== "HEAD") return "main-sync.apply";
  // EPIC-P92 (ADR-0132): Ergebnis der eigenen Session sichern — Mensch/Flotte tun es, Agent stellt den Antrag.
  if (method === "POST" && /^\/api\/sessions\/[^/]+\/artifacts$/.test(path)) return "artifacts.save";
  if (/^\/api\/sessions\/[^/]+\/workspace\/services\/[^/]+\/preview-ticket$/.test(path)) return "workspace.preview";
  if (/^\/api\/approvals\/[^/]+\/(decide|webauthn\/)/.test(path)) return "approvals.decide";
  if (path.startsWith("/api/tokens") || path.startsWith("/api/webauthn/register")) return "tokens.manage";
  if (path === "/api/fleet/pairing") return "fleet.unpair";
  if (path.startsWith("/api/fleet/")) return "fleet.manage";
  // BUG-0311 (T-PJ1): Projekt anlegen (git init in projectRoots dieses Hosts)
  // — ohne Mapping galt hier fail-closed deny, auch für den Heim-Hub eines
  // Menschen (ADR-0017 Positivliste „Projekte").
  if (path === "/api/projects" && method === "POST") return "projects.create";
  if (path === "/api/skills") return "skills.write";
  // EPIC-P68: a revision proposal writes nothing — it is a rewrite call like enhance.
  if (path === "/api/skills/revise") return "prompt.enhance";
  if (path.startsWith("/api/attachments")) return "attachments.upload";
  // Nur dieser Hub, nur von Hand: Bild aus dem lokalen Dateisystem holen.
  if (path.startsWith("/api/local-files")) return "files.readLocal";
  if (path.startsWith("/api/settings") || path.startsWith("/api/vault") || path === "/api/push/enabled") return "settings.manage";
  if (path.startsWith("/api/push/")) return "push.subscribe";
  if (path === "/api/prompt-enhance" || path === "/api/prompt-recommendation" || path === "/api/prompt-optimizer/feedback") return "prompt.enhance";
  // EPIC-P41 (ADR-0064): Verwaltung und Run-now — die Tabelle entscheidet (Mensch+Flotte; Agenten deny).
  if (path === "/api/automations" && method === "POST") return "automations.manage";
  if (/^\/api\/automations\/[^/]+\/run-now$/.test(path)) return "automations.runNow";
  if (/^\/api\/automations\/[^/]+\/resolve$/.test(path)) return "automations.manage";
  if (/^\/api\/automations\/[^/]+\/enable$/.test(path) || (path.startsWith("/api/automations/") && (method === "PATCH" || method === "DELETE"))) return "automations.manage";
  return null;
}

/** ADR-0129: jeder Weg zu einem Loop-Lauf ist `loops.start` — auch am `loop`-Feld vorbei über Adapter-Id oder `args.loop`. */
function startsLoop(body: unknown): boolean {
  const spec = (body ?? {}) as { loop?: unknown; adapter?: unknown; args?: unknown };
  if (spec.loop) return true;
  if (typeof spec.adapter === "string" && isLoopAdapter(spec.adapter)) return true;
  return typeof spec.args === "object" && spec.args !== null && LOOP_ARG in spec.args;
}
