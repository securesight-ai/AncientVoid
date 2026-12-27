import { describe, expect, it } from "vitest";
import { classifyProviderError, currentProviderFailureFromEvents, providerErrorEvent, providerQuotaResetTime } from "../../src/harness/provider-error.ts";

describe("classifyProviderError (ADR-0015)", () => {
  it.each(["You've hit your weekly limit", "You've hit your daily limit", "You’ve hit your usage limit"])("keeps %s out of automatic technical recovery", text => {
    expect(classifyProviderError(text).category).toBe("quota");
  });
  it("reads Cursor's Opus usage-limit text, including the cycle date", () => {
    const info = classifyProviderError(
      "ActionRequiredError: You've hit your usage limit for Opus You've saved $76 on API model usage this month with Pro. Your usage limits will reset when your monthly cycle ends on 12/5/2026.",
    );
    expect(info).toMatchObject({ category: "quota", title: "Kontingent erschöpft (Opus)", resetAt: "12/5/2026" });
    expect(info.detail).toContain("wieder frei ab 12/5/2026");
    expect(info.detail).toContain("andere Session");
  });

  it("keeps a usage-limit visible after a promptless resume", () => {
    const failure = currentProviderFailureFromEvents([
      { type: "system", summary: "cursor: Usage-Limit", payload: { kind: "cursor.usage_limit", line: "ActionRequiredError: You're out of usage." } },
      { type: "system", summary: "session.resumed", payload: { kind: "session.resumed" } },
      { type: "system", summary: "cursor · opus", payload: { kind: "cursor.model" } },
    ]);
    expect(failure).toMatchObject({ category: "quota", title: "Kontingent erschöpft" });
  });

  it("erkennt Claudes Session-Limit als Kontingent (Nutzerfund 2026-11-15, Presentation-Session)", () => {
    const info = classifyProviderError("You've hit your session limit · resets 2:20am (Europe/Berlin)");
    expect(info.category).toBe("quota");
    expect(info.title).toBe("Kontingent erschöpft (session)");
  });

  it("reads z.ai's usage-limit text with window and reset time", () => {
    const info = classifyProviderError("AI_APICallError: Usage limit reached for 5 hour. Your limit will reset at 2026-09-09 11:57:58", undefined, "UTC");
    expect(info).toMatchObject({ category: "quota", window: "5 h", resetAt: "2026-09-09 11:57:58" });
    expect(info.title).toBe("Kontingent erschöpft (5 h)");
    expect(info.detail).toContain("wieder frei am 09.09.2026, 03:57:58 UTC (Hub-Zeit; der Provider nannte 2026-09-09 11:57:58 UTC+8)");
  });

  it("BUG-0241: reads the localized quota window and reset reported by z.ai", () => {
    expect(classifyProviderError("429 已达到 5 小时的使用上限。您的限额将在 2026-11-21 06:34:19 重置。 (type=1308)")).toMatchObject({
      category: "quota",
      window: "5 h",
      resetAt: "2026-11-21 06:34:19",
    });
  });

  it("uses UTC+8 for z.ai quota timestamps without an offset and honors explicit offsets", () => {
    expect(providerQuotaResetTime("429 已达到 5 小时的使用上限。您的限额将在 2026-12-01 08:24:19 重置。 (type=1308)"))
      .toBe(Date.parse("2026-12-01T00:24:19Z"));
    expect(providerQuotaResetTime("429 Usage limit reached for 5 hour. Your limit will reset at 2026-12-01 08:24:19 (type=1308)"))
      .toBe(Date.parse("2026-12-01T00:24:19Z"));
    expect(providerQuotaResetTime("429 已达到 5 小时的使用上限。您的限额将在 2026-12-01T08:24:19Z 重置。 (type=1308)"))
      .toBe(Date.parse("2026-12-01T08:24:19Z"));
    // BUG-0375: Auch der englische Wortlaut ohne Code 1308 ist z.ais Meldung, also Pekinger Zeit.
    expect(providerQuotaResetTime("Usage limit reached for 5 hour. Your limit will reset at 2026-12-01 08:24:19")).toBe(Date.parse("2026-12-01T00:24:19Z"));
    // Ein fremder Provider mit „reset at“, aber ohne Offset: Zone unbekannt.
    expect(providerQuotaResetTime("You've hit your usage limit for Acme. It will reset at 2026-12-01 08:24:19")).toBeNull();
  });

  it("names rate limits, auth, network and server errors", () => {
    expect(classifyProviderError("API Error: 429 Too Many Requests").category).toBe("rate_limit");
    expect(classifyProviderError("rate_limit_error: slow down").category).toBe("rate_limit");
    expect(classifyProviderError("Claude AI usage limit reached|1790200000").category).toBe("quota");
    expect(classifyProviderError("401 Unauthorized: invalid x-api-key").category).toBe("auth");
    expect(classifyProviderError("fetch failed: getaddrinfo ENOTFOUND api.z.ai").category).toBe("network");
    expect(classifyProviderError("API Error: 529 Overloaded").category).toBe("server");
  });

  it("is honest about an opaque server error", () => {
    const info = classifyProviderError("Unexpected server error. Check server logs for details.", "err_9508ce50");
    expect(info.category).toBe("server");
    expect(info.title).toBe("Serverfehler beim Provider");
    expect(info.detail).toContain("keine Ursache");
    expect(info.detail).toContain("err_9508ce50");
    expect(info.detail).toMatch(/Kontingent|Rate-Limit/);
  });

  it("zeigt die Ursache des Evo-Pools statt Netzwerk oder Providerstörung", () => {
    // Was der Pool ablehnt, antwortet er mit 507 und einem Satz ab „Evo: “ — Pi wiederholt das nicht.
    const raw =
      '507: {"message":"Evo: Zu wenig Grafikspeicher für Qwen4 35B A3B: braucht ca. 46 GiB, frei sind 30 GiB. Halogen belegt den Rest. Halogen beenden oder Gemma 4 12B und Muse Glimmer 1.5 30B wählen."}';
    const info = classifyProviderError(raw);
    expect(info).toMatchObject({ category: "server", title: "Modell auf dem Evo nicht verfügbar" });
    expect(info.detail).toBe(
      "Zu wenig Grafikspeicher für Qwen4 35B A3B: braucht ca. 46 GiB, frei sind 30 GiB. Halogen belegt den Rest. Halogen beenden oder Gemma 4 12B und Muse Glimmer 1.5 30B wählen.",
    );
    expect(providerErrorEvent("pi", raw).summary).toBe("pi: Modell auf dem Evo nicht verfügbar");
    // Die Brücke nennt ihren Fall genauso.
    expect(classifyProviderError('502: {"message":"Evo: über den Vermittler nicht erreichbar"}').title).toBe("Modell auf dem Evo nicht verfügbar");
  });

  it("nennt eine mitten in der Antwort abgebrochene Modellantwort beim Namen (BUG-0477)", () => {
    // pi meldet einen Strom, der ohne Schluss endet — am 26.12.2026 nach einem
    // Grafikprozessor-Reset unter dem lokalen Modell. Weder Netzwerk noch „ohne Text“:
    // Die Antwort fehlt ab dieser Stelle.
    const info = classifyProviderError("Stream ended without finish_reason");
    expect(info).toMatchObject({ category: "server", title: "Antwort des Modells brach ab" });
    expect(info.detail).toContain("Erneut senden");
    expect(info.detail).toContain("ein anderes Modell wählen");
    expect(providerErrorEvent("pi", "Stream ended without finish_reason").summary).toBe("pi: Antwort des Modells brach ab");
  });

  it("trifft alle zehn Wortlaute von pi-ai für denselben Fall (BUG-0477)", () => {
    // Wörtlich aus dem Binary von pi 1.10.0 (pacman pi-coding-agent): zehn API-Implementierungen,
    // zehn Sätze. „pi-messages …“ steht dort ohne Namen vorne — der Name kommt zur Laufzeit dazu.
    const wordings = [
      "Stream ended without finish_reason",
      "Anthropic stream ended without a stop reason",
      "Azure OpenAI Responses stream ended without a stop reason",
      "Bedrock stream ended without a stop reason",
      "Codex stream ended without a stop reason",
      "OpenAI Responses stream ended without a stop reason",
      "Google stream ended without a finish reason after receiving 12 chunks",
      "Google Vertex stream ended without a finish reason after receiving 1 chunk",
      "Mistral stream ended without a finish reason",
      "pi-messages stream ended without a terminal event",
    ];
    for (const raw of wordings) expect(classifyProviderError(raw), raw).toMatchObject({ category: "server", title: "Antwort des Modells brach ab" });
    // Mit dem Vorbezeichner des Harness davor.
    expect(classifyProviderError("engine failed during turn: Stream ended without finish_reason")).toMatchObject({ category: "server", title: "Antwort des Modells brach ab" });
    // Was anders klingt, bleibt ehrlich unbekannt oder bei seiner Kategorie.
    expect(classifyProviderError("stream ended").category).toBe("unknown");
    expect(classifyProviderError("fetch failed: stream ended without finish_reason").category).toBe("network");
    expect(classifyProviderError("503: upstream closed").category).toBe("server");
    expect(classifyProviderError("").detail).toBe("ohne Text");
  });

  it("keeps unknown text unknown and shows it", () => {
    const info = classifyProviderError("something odd");
    expect(info).toMatchObject({ category: "unknown", title: "Fehler beim Provider" });
    expect(info.detail).toContain("something odd");
  });

  it("builds one chat-visible system event", () => {
    const event = providerErrorEvent("opencode", "Usage limit reached for 5 hour. Your limit will reset at 2026-09-09 11:57:58");
    expect(event).toMatchObject({ type: "system", payload: { kind: "provider.error", category: "quota", provider: "opencode" } });
    expect(event.summary).toBe("opencode: Kontingent erschöpft (5 h)");
  });
});

describe("BUG-0102 maki-Verbindungsfehler", () => {
  it("klassifiziert „could not connect“ als Netzwerk", () => {
    expect(classifyProviderError("Internal error: could not connect, check the server is running and the base URL is correct").category).toBe("network");
  });
});

describe("BUG-0265 Kontextüberlauf ist keine Anmeldefrage", () => {
  const roh = [
    '400: {"type":"invalid_request_error","message":"request exceeds the context window: prompt (237428 tokens) leaves no room to answer in the context (204800); requests are never truncated"}',
    '400: {"error":{"code":"context_length_exceeded","message":"This model maximum context length is 204800 tokens. However, your messages resulted in 237428 tokens."}}',
    "prompt is too long: 237428 tokens > 204800 maximum",
    "Der Kontext dieses Modells ist erschöpft — input is too long for the model",
  ];
  it.each(roh)("klassifiziert Kontextüberlauf als Kontext, nicht als Anmeldung: %s", (raw) => {
    const info = classifyProviderError(raw);
    expect(info.category).toBe("context");
    expect(info.title).toContain("Kontext");
    expect(info.detail).not.toMatch(/angemeldet|Schlüssel/);
  });

  it("nenennt die Tokenzahlen der Meldung", () => {
    const info = classifyProviderError(
      '400: {"type":"invalid_request_error","message":"request exceeds the context window: prompt (237428 tokens) leaves no room to answer in the context (204800); requests are never truncated"}',
    );
    expect(info.detail).toContain("237428");
    expect(info.detail).toContain("204800");
    expect(info.detail).toContain("Übergabe");
  });

  it.each(["401 Unauthorized", "invalid api key provided", "Not logged in · Please run /login", "authentication failure", "403 forbidden"])(
    "laesst echte Anmeldefehler bei auth: %s",
    (raw) => expect(classifyProviderError(raw).category).toBe("auth"),
  );

  it("liefert die Kontext-Pleite als handlungsfähige failure", () => {
    const failure = currentProviderFailureFromEvents([
      {
        type: "system",
        summary: "pi: Kontext des Modells reicht nicht",
        payload: { kind: "provider.error", category: "context", title: "Kontext des Modells reicht nicht", detail: "x" },
      },
    ]);
    expect(failure?.category).toBe("context");
  });
});

describe("BUG-0375: Die Freigabezeit steht in der Zeitzone des Hubs", () => {
  // Nutzerfund 10.12.2026: z.ais englische Kontingentmeldung ohne den Code 1308. Der Hub zeigte
  // „06:04:18 (Provider-Zeit)" — gemeint war Pekinger Zeit, also 23:04:18 am selben Tag bei uns.
  const roh = 'Internal error: Usage limit reached for 5 hour. Your limit will reset at 2026-12-11 06:04:18: {"service":"session","errorName":"provider.quota","status":429}';

  it("liest z.ais englische Kontingentmeldung ohne Code 1308 als Pekinger Zeit", () => {
    expect(providerQuotaResetTime(roh)).toBe(Date.parse("2026-12-10T22:04:18Z"));
  });

  it("nennt die Zeit des Hubs und daneben, was der Provider geschrieben hat", () => {
    const info = classifyProviderError(roh, undefined, "Europe/Berlin");
    expect(info.resetAt).toBe("2026-12-11 06:04:18");
    expect(info.detail).toContain("Der Provider ist wieder frei am 10.12.2026, 23:04:18 MEZ (Hub-Zeit; der Provider nannte 2026-12-11 06:04:18 UTC+8).");
  });

  it("rechnet die Meldung mit Code 1308 und explizite Offsets ebenfalls in die Hub-Zeit", () => {
    expect(classifyProviderError("429 已达到 5 小时的使用上限。您的限额将在 2026-12-01 08:24:19 重置。 (type=1308)", undefined, "America/New_York").detail)
      .toContain("wieder frei am 30.11.2026, 19:24:19 GMT-5 (Hub-Zeit");
    expect(classifyProviderError("429 已达到 5 小时的使用上限。您的限额将在 2026-12-01T08:24:19Z 重置。 (type=1308)", undefined, "Europe/Berlin").detail)
      .toContain("wieder frei am 01.12.2026, 09:24:19 MEZ (Hub-Zeit; der Provider nannte 2026-12-01T08:24:19Z UTC).");
  });

  it("sagt es, wenn die Zeitzone des Providers unbekannt ist, statt eine nackte Uhrzeit zu zeigen", () => {
    const info = classifyProviderError("You've hit your usage limit for Acme. It will reset at 2026-12-11 06:04:18", undefined, "Europe/Berlin");
    expect(info.resetAt).toBe("2026-12-11 06:04:18");
    expect(info.detail).toContain("wieder frei ab 2026-12-11 06:04:18 (in der Zeitzone des Providers");
    expect(info.detail).not.toContain("Hub-Zeit");
  });

  it("lässt ein reines Datum ohne Uhrzeit, wie es ist", () => {
    const info = classifyProviderError(
      "ActionRequiredError: You've hit your usage limit for Opus Your usage limits will reset when your monthly cycle ends on 12/5/2026.",
      undefined,
      "Europe/Berlin",
    );
    expect(info.detail).toContain("wieder frei ab 12/5/2026 (Provider-Zeit).");
  });

  it("zeigt die Hub-Zeit auch für Ereignisse, die vor dem Fix gespeichert wurden", () => {
    const alt = {
      type: "system",
      summary: "opencode: Kontingent erschöpft (5 h)",
      payload: {
        kind: "provider.error",
        category: "quota",
        title: "Kontingent erschöpft (5 h)",
        detail: "Der Provider ist wieder frei ab 2026-12-11 06:04:18 (Provider-Zeit). Danach mit „Weiter“ fortsetzen.",
        raw: roh,
      },
    };
    expect(currentProviderFailureFromEvents([alt], "Europe/Berlin")?.detail).toContain("wieder frei am 10.12.2026, 23:04:18 MEZ (Hub-Zeit");
  });
});
