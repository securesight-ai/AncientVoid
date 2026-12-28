/**
 * EPIC-P128 T128.19: bei mehreren Bildschirmen meldet nur einer mit Ton. Wer zuerst bedient wurde, hält die Sperre; der
 * Browser gibt sie beim Schließen oder Absturz an den nächsten weiter. Erst nach einer Geste, denn vorher darf ein Fenster
 * keinen Ton abspielen und bliebe als Sprecher stumm. Ohne Web Locks (kein HTTPS) spielt jedes Fenster wie bisher.
 */
let speaks = true;

export const soundLeader = (): boolean => speaks;

export function installSoundLeader(locks: Pick<LockManager, "request"> | undefined = navigator.locks, events: EventTarget = window): void {
  if (!locks) return;
  speaks = false;
  let asked = false;
  const claim = () => {
    if (asked) return;
    asked = true;
    void locks.request("ancientvoid.sound", () => {
      speaks = true;
      return new Promise<void>(() => undefined);
    });
  };
  events.addEventListener("pointerdown", claim, { once: true });
  events.addEventListener("keydown", claim, { once: true });
}
