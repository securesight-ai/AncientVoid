import { expect, it } from "vitest";
import { SECRET_HELD, SecretGuard } from "@ancientvoid/contracts";
import { secretHold } from "../../../src/features/access/domain/secret-hold.ts";

// T106.48: die sessions-Routen erkennen den Halt am Vertragscode, nicht an der Klasse aus access.
it("hält mit dem Vertragscode an und nennt Pfad und Namen, nie den Wert (EPIC-P97 T97.3)", () => {
  const guard = new SecretGuard();
  const value = "Schlehe-5512-Ried";
  guard.protect(value, "API_KEY");
  const held = secretHold("/h/secrets.env", { prompt: `nimm ${value}` }, guard);
  expect(held).toBeInstanceOf(Error);
  expect(held).toMatchObject({ code: SECRET_HELD, path: "/h/secrets.env", names: ["API_KEY"] });
  expect(held!.message).not.toContain(value);
  expect(secretHold("/h/secrets.env", { prompt: "nichts Geheimes" }, guard)).toBeNull();
});
