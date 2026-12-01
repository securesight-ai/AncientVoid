import { z } from "zod";

/**
 * ADR-0138: Versionsflächen einer Session/eines Repo — Registry-fähig,
 * damit Git / GitLab / GitHub / Entire (und spätere Provider) parallel und
 * ohne Card-Sondercode angebunden werden.
 */

export const VCS_PROVIDER_IDS = ["git", "gitlab", "github", "entire"] as const;
export type VcsProviderId = (typeof VCS_PROVIDER_IDS)[number];

export const VcsProviderIdSchema = z.enum(VCS_PROVIDER_IDS);

/** Kurzlabel auf den Karten-Knöpfen (z. B. `gl`, `gh`). */
export const VCS_ABBREV: Record<VcsProviderId, string> = {
  git: "git",
  gitlab: "gl",
  github: "gh",
  entire: "et",
};

export const VcsOpenTarget = z.discriminatedUnion("mode", [
  z.object({
    mode: z.literal("session-tab"),
    tab: z.enum(["git", "forge"]),
  }),
  z.object({
    mode: z.literal("external"),
  }),
]);
export type VcsOpenTarget = z.infer<typeof VcsOpenTarget>;

export const VcsSurface = z.object({
  id: VcsProviderIdSchema,
  abbrev: z.string().min(1).max(8),
  open: VcsOpenTarget,
  /** Web-URL des Remotes, wenn ableitbar — Hybrid-Fallback und Langdruck. */
  externalUrl: z.string().url().nullable(),
});
export type VcsSurface = z.infer<typeof VcsSurface>;

export const VcsSurfacesReport = z.object({
  surfaces: z.array(VcsSurface),
});
export type VcsSurfacesReport = z.infer<typeof VcsSurfacesReport>;
