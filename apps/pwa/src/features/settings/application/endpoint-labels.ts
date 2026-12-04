import { t } from "../../../shared/i18n/index.ts";
import type { EndpointKind } from "../../../shared/api.ts";

export const KIND_LABEL: Record<EndpointKind, string> = {
  llm: t("settings.llm"),
  image: t("settings.image_recognition"),
  video: t("settings.video_recognition"),
  other: t("notifications.section_rest"),
};
