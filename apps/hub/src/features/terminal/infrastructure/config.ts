/**
 * EPIC-P106 T106.65 — Config-Felder von `terminal` (vorher `core/platform/config.ts`); Teilschema der Hub-Config.
 * `composition/config.ts` setzt sie zu `HubConfig` zusammen, in unveränderter Feldreihenfolge.
 */
import { z } from "zod";

export const terminalConfig = {
  /**
   * ADR-0087: Allowlist für den PWA-Terminal-Tab.
   * Jedes Ziel: `ssh` (OpenSSH-Host/Alias) oder `local: true` (Hub-Host).
   * Lokale Ziele starten optional eine konkrete Shell (Pfad oder Name,
   * Default bash). Ohne Abschnitt: leere Liste — plus Auto-Erkennung
   * (terminalAutodetect): Shells aus /etc/shells und herdr aus PATH
   * (Nachtrag 2026-11-28, herdr vor den Shells, config first bleibt).
   */
  terminals: z
    .array(
      z
        .object({
          id: z.string().min(1).max(64).regex(/^[a-z0-9][a-z0-9_-]{0,63}$/),
          label: z.string().min(1).max(80),
          ssh: z.string().min(1).max(200).optional(),
          local: z.boolean().optional(),
          shell: z.string().min(1).max(64).regex(/^[A-Za-z0-9/._-]+$/).optional(),
        })
        .superRefine((v, ctx) => {
          const hasSsh = Boolean(v.ssh);
          const hasLocal = v.local === true;
          if (hasSsh === hasLocal) {
            ctx.addIssue({ code: "custom", message: "terminals[]: genau eines von ssh | local=true" });
          }
          if (v.shell && !hasLocal) {
            ctx.addIssue({ code: "custom", message: "terminals[]: shell nur für local=true" });
          }
        }),
    )
    .max(20)
    .default([]),
  /** ADR-0087 Nachtrag: Auto-Erkennung lokaler Terminal-Ziele — Shells aus /etc/shells (2026-11-23) und herdr aus PATH (2026-11-28). */
  terminalAutodetect: z.boolean().default(true),
};
