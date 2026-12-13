import type { VcsProviderId } from "@ancientvoid/contracts";

/** i18n-Schlüssel je Provider — auch von settings als Kopie genutzt. */
export const VCS_LABEL_KEY: Record<VcsProviderId, `vcs.${VcsProviderId}`> = {
  git: "vcs.git",
  gitlab: "vcs.gitlab",
  github: "vcs.github",
  entire: "vcs.entire",
};
