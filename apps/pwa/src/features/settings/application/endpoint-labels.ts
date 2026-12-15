import { t } from "../../../shared/i18n/index.ts";
import type { EndpointKind } from "@ancientvoid/contracts";
import { tSettings } from "../i18n.ts";

export const KIND_LABEL: Record<EndpointKind, string> = {
  llm: tSettings("settings.llm"),
  image: tSettings("settings.image_recognition"),
  video: tSettings("settings.video_recognition"),
  other: t("notifications.section_rest"),
};
