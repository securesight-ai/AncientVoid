import { StringDecoder } from "node:string_decoder";
import {
  TERMINAL_BACKLOG_CHARS,
  TERMINAL_CLOSE_END,
  TERMINAL_DETACH_TTL_MS,
  TERMINAL_MAX_ACTIVE,
  TERMINAL_MAX_PENDING_TICKETS,
  TERMINAL_TICKET_TTL_MS,
  type TerminalFrame,
  type TerminalList,
  type TerminalTicket,
} from "@ancientvoid/contracts";
import type { FastifyInstance, FastifyRequest } from "fastify";
import WebSocket, { type RawData } from "ws";
import { extractToken } from "../../../shared/session/auth.ts";
import { StreamTickets } from "../../../shared/session/stream-tickets.ts";
import type { TerminalIo } from "../application/ports.ts";
import type { TerminalChild } from "../application/ports.ts";
import { ptySlavePath, resizePty } from "../application/pty-resize.ts";

export interface TerminalConfigEntry {
  id: string;
  label: string;
  ssh?: string;
  local?: boolean;
  /** Pfad oder Name der Shell für lokale Ziele (Default bash, ADR-0087 Nachtrag). */
  shell?: string;
}

function send(socket: WebSocket, frame: TerminalFrame): void {
  if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(frame));
}

function parseFrame(raw: RawData): TerminalFrame | null {
  try {
    const text = Buffer.isBuffer(raw)
      ? raw.toString("utf8")
      : Array.isArray(raw)
        ? Buffer.concat(raw).toString("utf8")
        : Buffer.from(raw).toString("utf8");
    const parsed = JSON.parse(text) as TerminalFrame;
    if (!parsed || typeof parsed !== "object" || !("t" in parsed)) return null;
    return parsed;
  } catch {
    return null;
  }
}

function spawnShell(
  io: TerminalIo,
  target: TerminalConfigEntry,
  cols: number,
  rows: number,
): { child: TerminalChild; ptyReady: Promise<boolean> } {
  const env = {
    ...process.env,
    TERM: "xterm-256color",
    COLORTERM: "truecolor",
    COLUMNS: String(cols),
    LINES: String(rows),
  };
  if (target.local) {
    // Kein node-pty: `script` allokiert ein PTY ohne natives Addon (Linux).
    // Login-Flag nur, wo die Shell eines kennt (bash/zsh); dash & co. brechen sonst.
    const shell = target.shell ?? "bash";
    const name = shell.split("/").pop() ?? shell;
    const cmd = name === "bash" || name === "zsh" ? `${shell} -l` : shell;
    // ADR-0087 Nachtrag 2026-11-28: `script` allokiert das PTY ohne Größe —
    // TUIs (herdr) verweigern dann den Start („zero-sized grid“). stty im
    // PTY dimensioniert, bevor exec Shell/TUI startet; Live-Resize per r-Frame.
    const child = io.spawnPiped(
      "script",
      ["-qfc", `stty rows ${rows} cols ${cols}; printf r >&3; exec 3>&-; exec ${cmd}`, "/dev/null"],
      { env, extraPipe: true },
    );
    // Der private Kanal meldet das Ende der Größeninitialisierung ohne Terminal-Ausgabe.
    const marker = child.stdio[3]!;
    const ptyReady = new Promise<boolean>((resolve) => {
      marker.once("data", () => {
        resolve(true);
        marker.destroy();
      });
      marker.once("error", () => resolve(false));
      marker.once("close", () => resolve(false));
    });
    return { child, ptyReady };
  }
  const host = target.ssh!;
  return {
    child: io.spawnPiped("ssh", ["-tt", "-o", "BatchMode=yes", host], { env }),
    ptyReady: Promise.resolve(false),
  };
}

interface TerminalSession {
  id: string;
  targetId: string;
  child: TerminalChild;
  /** Letzte Ausgabe; beim Wiederverbinden erneut gesendet. */
  backlog: string;
  socket: WebSocket | null;
  /** Läuft, solange niemand verbunden ist (TERMINAL_DETACH_TTL_MS). */
  reaper: NodeJS.Timeout | null;
  lastSeen: number;
  /** Aufgelöster PTY-Slave für Live-Resize (null = noch unbekannt). */
  ptyPath: string | null;
  ptyReady: Promise<boolean>;
  pendingResize: { cols: number; rows: number } | null;
  /** Nach dem Wiederanhängen: TUI zum Voll-Neuzeichnen stoßen (BUG-0332). */
  pendingRepaint: boolean;
  /** Zuletzt gesetzte PTY-Größe (für den Stör-Stapel). */
  size: { cols: number; rows: number } | null;
  resizing: boolean;
}

const REPLAY_CHUNK = 16_000;

function isLowSurrogate(code: number): boolean {
  return code >= 0xDC00 && code <= 0xDFFF;
}

/**
 * BUG-0331: Backlog-Stücke dürfen kein Surrogatpaar (4-Byte-Zeichen, Emoji)
 * zerreissen — sonst bekommt der Client zwei einsame Hälften (zwei �).
 * Beginnt der Rest genau mit der zweiten Hälfte, gehört sie noch zum Stück.
 */
export function splitBacklog(text: string, size: number): string[] {
  const chunks: string[] = [];
  for (let i = 0; i < text.length; ) {
    let end = Math.min(i + size, text.length);
    if (end < text.length && isLowSurrogate(text.charCodeAt(end))) end++;
    chunks.push(text.slice(i, end));
    i = end;
  }
  return chunks;
}

/** Letzte n Zeichen; eine abgeschnittene zweite Paarhälfte am Anfang fällt weg. */
export function tailWellFormed(text: string, n: number): string {
  const start = Math.max(0, text.length - n);
  return start < text.length && isLowSurrogate(text.charCodeAt(start)) ? text.slice(start + 1) : text.slice(start);
}

/**
 * ADR-0087: Allowlist-Terminals über Ticket-WebSocket.
 * Ohne Config: leere Liste. Spawn nur für konfigurierte ids.
 * Nachtrag: Die Shell gehört einer Hub-Sitzung, nicht der WebSocket —
 * Trennen hängt nur ab, `?session=<id>` hängt wieder an.
 * EPIC-P112 T112.32: spawn/UUID hinter TerminalIo (kein node:child_process/crypto).
 */
export function registerTerminalRoutes(
  app: FastifyInstance,
  terminals: readonly TerminalConfigEntry[],
  io: TerminalIo,
): void {
  const byId = new Map(terminals.map((t) => [t.id, t]));
  const tickets = new StreamTickets<string>(TERMINAL_TICKET_TTL_MS, TERMINAL_MAX_PENDING_TICKETS);
  const sessions = new Map<string, TerminalSession>();

  const end = (session: TerminalSession): void => {
    sessions.delete(session.id);
    if (session.reaper) clearTimeout(session.reaper);
    session.reaper = null;
    const { child } = session;
    if (child.exitCode === null && !child.killed) {
      child.kill("SIGTERM");
      setTimeout(() => {
        if (child.exitCode === null) child.kill("SIGKILL");
      }, 2_000).unref();
    }
  };

  const detach = (session: TerminalSession): void => {
    session.socket = null;
    session.lastSeen = Date.now();
    if (session.reaper) clearTimeout(session.reaper);
    session.reaper = setTimeout(() => end(session), TERMINAL_DETACH_TTL_MS);
    session.reaper.unref();
  };

  /** Platz für eine neue Shell: notfalls die am längsten getrennte opfern. */
  const makeRoom = (): boolean => {
    if (sessions.size < TERMINAL_MAX_ACTIVE) return true;
    let oldest: TerminalSession | null = null;
    for (const s of sessions.values()) {
      if (!s.socket && (!oldest || s.lastSeen < oldest.lastSeen)) oldest = s;
    }
    if (!oldest) return false;
    end(oldest);
    return true;
  };

  /**
   * Erst nach dem initialen stty und immer seriell anwenden, damit die jüngste
   * Größe gewinnt. `repaint` (BUG-0332): nach dem Wiederanhängen ist der
   * Backlog nur ein Schwanz — diff-basierte TUIs (herdr) ergeben darauf ein
   * zerstückeltes Bild. Zwei SIGWINCH (Reihe kurz weg, wieder her) lassen sie
   * komplett neu zeichnen; Shells zeichnen nur die Prompt-Zeile. Ein
   * zwischenzeitlich eingetroffenes r-Frame gewinnt: erst dimensionieren.
   */
  const resize = async (session: TerminalSession, cols: number, rows: number, repaint = false): Promise<void> => {
    session.pendingResize = { cols, rows };
    if (repaint) session.pendingRepaint = true;
    if (session.resizing) return;
    session.resizing = true;
    try {
      if (!(await session.ptyReady) || !sessions.has(session.id)) return;
      if (session.ptyPath === null && session.child.pid !== undefined) {
        session.ptyPath = await ptySlavePath(io, session.child.pid);
      }
      while ((session.pendingResize || session.pendingRepaint) && session.ptyPath !== null && sessions.has(session.id)) {
        const size = session.pendingResize;
        session.pendingResize = null;
        if (size) {
          await resizePty(io, session.ptyPath, size.cols, size.rows);
          session.size = size;
        }
        if (session.pendingResize || !session.pendingRepaint || !session.size || session.size.rows <= 2) continue;
        session.pendingRepaint = false;
        await resizePty(io, session.ptyPath, session.size.cols, session.size.rows - 1);
        await resizePty(io, session.ptyPath, session.size.cols, session.size.rows);
      }
    } finally {
      session.pendingResize = null;
      session.resizing = false;
    }
  };

  const start = (target: TerminalConfigEntry, cols: number, rows: number): TerminalSession => {
    const { child, ptyReady } = spawnShell(io, target, cols, rows);
    const session: TerminalSession = {
      id: io.randomUUID(),
      targetId: target.id,
      child,
      backlog: "",
      socket: null,
      reaper: null,
      lastSeen: Date.now(),
      ptyPath: null,
      ptyReady,
      pendingResize: null,
      pendingRepaint: false,
      size: { cols, rows },
      resizing: false,
    };
    sessions.set(session.id, session);
    // BUG-0331: je Stream ein Decoder — er hält einen angefangenen Codepunkt
    // über die Chunk-Grenze zurück, statt ihn als � zu ersetzen.
    const stdout = new StringDecoder("utf8");
    const stderr = new StringDecoder("utf8");
    const onOutput = (decode: StringDecoder) => (buf: Buffer): void => {
      const d = decode.write(buf);
      if (!d) return;
      session.backlog = tailWellFormed(session.backlog + d, TERMINAL_BACKLOG_CHARS);
      if (session.socket) send(session.socket, { t: "o", d });
    };
    child.stdout.on("data", onOutput(stdout));
    child.stderr.on("data", onOutput(stderr));
    child.on("error", (err) => {
      if (session.socket) {
        send(session.socket, { t: "e", m: err.message.slice(0, 200) });
        session.socket.close(1011, "child error");
      }
      end(session);
    });
    child.on("close", (code) => {
      const socket = session.socket;
      session.socket = null;
      if (socket) {
        send(socket, { t: "x", code: code ?? -1 });
        if (socket.readyState === WebSocket.OPEN) socket.close(1000, "exit");
      }
      end(session);
    });
    return session;
  };

  const attach = (session: TerminalSession, browser: WebSocket): void => {
    const previous = session.socket;
    session.socket = browser;
    if (session.reaper) clearTimeout(session.reaper);
    session.reaper = null;
    if (previous && previous !== browser) previous.close(4409, "terminal taken over");
    send(browser, { t: "s", id: session.id });
    for (const chunk of splitBacklog(session.backlog, REPLAY_CHUNK)) {
      send(browser, { t: "o", d: chunk });
    }
    browser.on("message", (raw) => {
      const frame = parseFrame(raw);
      if (!frame || session.socket !== browser || !session.child.stdin.writable) return;
      if (frame.t === "i") session.child.stdin.write(frame.d);
      // Resize ohne node-pty: best effort per /proc + stty (Nachtrag 2026-11-28).
      else if (frame.t === "r") {
        // BUG-0336: xterm kann beim Schrumpfen Zeilen des Alt-Bildschirms verlieren und danach wieder die alte
        // Größe melden — der Hub sah nur die letzte. Jedes r-Frame muss die Anwendung zum Neuzeichnen bringen,
        // auch wenn die Größe schon gilt (sonst bleibt TIOCSWINSZ ohne Änderung und ohne SIGWINCH).
        const current = session.pendingResize ?? session.size;
        void resize(session, frame.cols, frame.rows, current?.cols === frame.cols && current.rows === frame.rows);
      }
    });
    browser.on("close", (code) => {
      if (session.socket !== browser) return;
      if (code === TERMINAL_CLOSE_END) end(session);
      else detach(session);
    });
    browser.on("error", () => {
      if (session.socket === browser) detach(session);
    });
  };

  app.addHook("preClose", async () => {
    tickets.clear();
    for (const session of [...sessions.values()]) end(session);
  });

  app.get("/api/terminals", async (): Promise<TerminalList> => ({
    terminals: terminals.map(({ id, label, ssh, local }) => ({
      id,
      label,
      ...(ssh ? { ssh } : {}),
      ...(local ? { local: true } : {}),
    })),
  }));

  app.post("/api/terminals/:id/ticket", async (req: FastifyRequest, reply) => {
    const id = (req.params as { id?: string }).id ?? "";
    if (!byId.has(id)) return reply.code(404).send({ error: "Unbekanntes Terminal-Ziel." });
    const token = extractToken(req);
    if (!token) return reply.code(401).send({ error: "device token required" });
    const result: TerminalTicket | undefined = tickets.issue(id);
    if (!result) return reply.code(503).send({ error: "Zu viele offene Terminal-Tickets." });
    return reply.header("cache-control", "no-store").code(201).send(result);
  });

  app.get("/api/terminals/:id/stream", { websocket: true }, (browser, req) => {
    const id = (req.params as { id?: string }).id ?? "";
    const target = byId.get(id);
    const query = req.query as { ticket?: unknown; cols?: unknown; rows?: unknown; session?: unknown } | undefined;
    if (!target || !tickets.consume(query?.ticket, (targetId) => targetId === id)) {
      browser.close(4401, "invalid or expired terminal ticket");
      return;
    }
    const cols = Math.min(300, Math.max(20, Number(query?.cols) || 80));
    const rows = Math.min(120, Math.max(8, Number(query?.rows) || 24));

    const resume = typeof query?.session === "string" ? sessions.get(query.session) : undefined;
    if (resume && resume.targetId === id) {
      attach(resume, browser);
      // Der neue Client bringt seine eigene Größe — best effort übernehmen und
      // die Anwendung nach dem Backlog-Schwanz komplett neu zeichnen lassen.
      void resize(resume, cols, rows, true);
      return;
    }
    if (!makeRoom()) {
      browser.close(1013, "too many terminal streams");
      return;
    }
    let session: TerminalSession;
    try {
      session = start(target, cols, rows);
    } catch (err) {
      send(browser, { t: "e", m: err instanceof Error ? err.message : "spawn failed" });
      browser.close(1011, "spawn failed");
      return;
    }
    attach(session, browser);
  });
}
