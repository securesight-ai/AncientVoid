import { Card } from "../../../shared/ui/index.ts";
import { useSessionFrame } from "../application/frame-context.ts";
import { useProfile } from "../application/use-profile.ts";
import { tSession } from "../i18n.ts";

export function ProfilePicker({ initial = "full" }: { initial?: "full" | "chat" }) {
  const { profile } = useSessionFrame().device;
  const value = useProfile() ?? initial;
  return (
    <Card class="profile-picker">
      <label>{tSession("session.ui_profile")}
        <select value={value} onChange={(e) => {
          const next = e.currentTarget.value;
          if (next === "chat" || next === "coding" || next === "full") profile.save(next);
        }}>
          <option value="chat">{tSession("session.chat_research")}</option>
          <option value="coding">{tSession("session.coding_profile")}</option>
          <option value="full">{tSession("session.full_profile")}</option>
        </select>
      </label>
      <small class="dim">{tSession("session.profile_hint")}</small>
    </Card>
  );
}
