import { useEffect, useState } from "preact/hooks";
import type { AvdDescriptor } from "@ancientvoid/contracts";
import { DEVICE_AVD_PROFILES, DEVICE_DEFAULT_IMAGE, DEVICE_DEFAULT_PROFILE } from "@ancientvoid/contracts";
import { useDevicesFrame } from "../application/frame-context.ts";
import { Button } from "../../../shared/ui/index.ts";
import { tDevices } from "../i18n.ts";

/** In-App-Setup (2026-11-24): neuen AVD anlegen — Name, installiertes Image, Geräteprofil. */
export function CreateAvd({ busy, online, created, onCreated, onError }: { busy: boolean; online: boolean; created: string | null; onCreated: (name: string) => void; onError: (m: string) => void }) {
  const devicesFrame = useDevicesFrame();
  const [name, setName] = useState("");
  const [image, setImage] = useState(DEVICE_DEFAULT_IMAGE);
  const [profile, setProfile] = useState<string>(DEVICE_DEFAULT_PROFILE);
  const [images, setImages] = useState<string[]>([]);
  useEffect(() => {
    void devicesFrame.api
      .deviceImages()
      .then((r) => {
        setImages(r.images);
        if (r.images.length > 0 && !r.images.includes(DEVICE_DEFAULT_IMAGE)) setImage(r.images[0]!);
      })
      .catch(() => undefined);
  }, []);
  return (
    <div data-testid="device-avd-create">
      <form
        class="browser-type"
        onSubmit={(e) => {
          e.preventDefault();
          const trimmed = name.trim();
          if (!trimmed) return;
          void devicesFrame.api
            .deviceCreateAvd({ name: trimmed, image, profile })
            .then((avd: AvdDescriptor) => {
              setName("");
              onCreated(avd.name);
            })
            .catch((err) => onError(err instanceof Error ? err.message : "AVD-Anlage fehlgeschlagen"));
        }}
      >
        <input aria-label={tDevices("devices.avd_name")} placeholder={tDevices("devices.avd_name")} value={name} disabled={!online || busy} maxLength={32} data-testid="device-avd-name" onInput={(e) => setName((e.target as HTMLInputElement).value)} />
        <select aria-label={tDevices("devices.avd_image")} value={image} disabled={!online} data-testid="device-avd-image" onChange={(e) => setImage((e.target as HTMLSelectElement).value)}>
          {(images.length > 0 ? images : [DEVICE_DEFAULT_IMAGE]).map((i) => <option key={i} value={i}>{i}</option>)}
        </select>
        <select aria-label={tDevices("devices.avd_profile")} value={profile} disabled={!online} data-testid="device-avd-profile" onChange={(e) => setProfile((e.target as HTMLSelectElement).value)}>
          {DEVICE_AVD_PROFILES.map((p) => <option key={p} value={p}>{p}</option>)}
        </select>
        <Button type="submit" disabled={!online || busy || !name.trim() || !image} data-testid="device-avd-create-btn">{tDevices("devices.avd_create_btn")}</Button>
      </form>
      {created && <div class="dim" data-testid="device-avd-created">{tDevices("devices.avd_created")} „{created}“</div>}
    </div>
  );
}
