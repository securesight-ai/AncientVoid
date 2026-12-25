import type { EmbedProblem, EntryVerdict } from "../domain/target.ts";
import type { AppsI18nKey } from "../i18n.ts";

/** Textschlüssel nach Öffnungsart und Problem — im Formular und auf der App-Seite dieselben. */
export const OPENS_TEXT: Record<EntryVerdict["kind"], AppsI18nKey> = {
  embed: "apps.opens_embed",
  external: "apps.opens_external",
  device: "apps.opens_device",
  desktop: "apps.opens_desktop",
};

export const PROBLEM_TEXT: Record<EmbedProblem, AppsI18nKey> = {
  scheme: "apps.problem_scheme",
  userinfo: "apps.problem_userinfo",
  control: "apps.problem_control",
  host: "apps.problem_host",
  query: "apps.problem_query",
  fragment: "apps.problem_fragment",
  path: "apps.problem_path",
  "not-allowed": "apps.problem_not_allowed",
  hub: "apps.problem_hub",
};
