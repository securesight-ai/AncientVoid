import { describe, expect, it } from "vitest";
import { loopbackFromOutput } from "../../../src/features/code/domain/loopback.ts";

/** EPIC-P119 T119.6 (ADR-0156): nur Loopback mit Port, umgeschrieben auf 127.0.0.1; Fremdes öffnet nichts. */
describe("loopbackFromOutput", () => {
  it("nimmt die erste Loopback-Adresse und schreibt sie auf 127.0.0.1 um", () => {
    expect(loopbackFromOutput("  ➜  Local:   http://localhost:5173/\n  Network: http://0.0.0.0:5173/")).toBe("http://127.0.0.1:5173/");
    expect(loopbackFromOutput("bereit auf http://0.0.0.0:4173/app")).toBe("http://127.0.0.1:4173/app");
    expect(loopbackFromOutput("http://[::1]:8080/x")).toBe("http://127.0.0.1:8080/x");
    expect(loopbackFromOutput('node -e "…" "Local: http://127.0.0.1:5173/"')).toBe("http://127.0.0.1:5173/");
  });

  it("fremde Hosts, Adressen ohne Port und Links im Pfad einer fremden URL öffnen nichts", () => {
    expect(loopbackFromOutput("Docs: https://example.com/http://localhost:9999")).toBeNull();
    expect(loopbackFromOutput("siehe http://localhost/ ohne Port")).toBeNull();
    expect(loopbackFromOutput("http://example.invalid:5173/")).toBeNull();
    expect(loopbackFromOutput("kein Server")).toBeNull();
  });
});
