/**
 * EPIC-P106 T106.65 — Config-Felder von `devices` (vorher `core/platform/config.ts`); Teilschema der Hub-Config.
 * `composition/config.ts` setzt sie zu `HubConfig` zusammen, in unveränderter Feldreihenfolge.
 */
import { z } from "zod";

export const devicesConfig = {
  /** EPIC-P42 (ADR-0067): Android-Testgeräte. sdkRoot/avdHome zeigen auf die SDK-/AVD-Installation
   * (z. B. /mnt/data/toolchain/android-sdk); ohne sdkRoot (auch keine env ANDROID_SDK_ROOT)
   * meldet der Dienst ehrlich „nicht verfügbar“. Leere Allowlist = alle AVDs des AVD-Home wählbar. */
  devices: z
    .object({
      sdkRoot: z.string().optional(),
      avdHome: z.string().optional(),
      avdAllowlist: z.array(z.string().min(1).max(64)).max(10).default([]),
      maxEmulators: z.number().int().min(1).max(2).default(1),
      /** KVM-Gerät der Bereitschaftsprüfung (Standard /dev/kvm) — Override für Umgebungen
       * ohne KVM (Container/CI): z. B. auf ein Dummy-Gerät zeigen, wenn nur Fake-Emulatoren laufen. */
      kvmPath: z.string().optional(),
      /** In-App-Setup (2026-11-24): Download-Quellen und Paketliste — Overrides für
       * Spiegel/Offline-Installationen; ohne Angabe gelten die angepinnten Defaults. */
      setup: z
        .object({
          jdkUrl: z.string().url().optional(),
          toolsUrl: z.string().url().optional(),
          packages: z.array(z.string().min(1).max(120)).max(8).optional(),
        })
        .default({}),
    })
    .default({ avdAllowlist: [], maxEmulators: 1, setup: {} }),
};
