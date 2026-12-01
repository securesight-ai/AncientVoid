import { describe, expect, it } from "vitest";
import { detectAccessNeeds } from "../../src/access/detect.ts";
import { SecretGuard } from "../../src/observability/secrets.ts";

// Nachgestellte Werkzeugausgaben, erfundene Namen.
describe("detectAccessNeeds (EPIC-P97, AC-P97-2)", () => {
  it.each([
    ["sudo: a password is required", "sudo", "SUDO_PASSWORD"],
    ["sudo: a terminal is required to read the password; either use the -S option", "sudo", "SUDO_PASSWORD"],
    ["sudo-rs: interactive authentication is required", "sudo", "SUDO_PASSWORD"],
    ["[sudo] Passwort für anna: ", "sudo", "SUDO_PASSWORD"],
    ["deploy@box-1.invalid: Permission denied (publickey,password).", "ssh", "SSH_BOX_1_INVALID_PASSWORD"],
    ["Permission denied (publickey).\nfatal: Could not read from remote repository.", "ssh", "SSH_PASSWORD"],
    ['psql: error: connection failed: FATAL:  password authentication failed for user "app"', "database", "DB_APP_PASSWORD"],
    ["psql: error: fe_sendauth: no password supplied", "database", "DATABASE_PASSWORD"],
    ["ERROR 1045 (28000): Access denied for user 'report'@'localhost' (using password: NO)", "database", "DB_REPORT_PASSWORD"],
    ["(error) NOAUTH Authentication required.", "database", "DATABASE_PASSWORD"],
    ["Error: BEISPIEL_API_KEY environment variable is not set", "api", "BEISPIEL_API_KEY"],
    ["run.sh: line 3: DEPLOY_TOKEN: unbound variable", "api", "DEPLOY_TOKEN"],
    ["KeyError: 'BEISPIEL_API_KEY'", "api", "BEISPIEL_API_KEY"],
    ["HTTP/2 401 \ncontent-type: application/json", "api", "API_KEY"],
    ['{"error":{"type":"authentication_error"}}', "api", "API_KEY"],
    ["curl: (22) The requested URL returned error: 401 Unauthorized", "api", "API_KEY"],
  ])("erkennt: %s", (text, access, name) => {
    expect(detectAccessNeeds(text)).toEqual([{ access, name }]);
  });

  it.each([
    "total 12\ndrwxr-xr-x 2 anna anna 4096 .",
    "open: Permission denied",
    "Der Test prüft, dass ohne Token 401 kommt.",
    "expect(response.statusCode).toBe(401);",
    "The password is required to be at least 8 characters.",
    "Tests 401 passed",
    "if (!process.env.BEISPIEL_API_KEY) return;",
  ])("bleibt still bei: %s", (text) => {
    expect(detectAccessNeeds(text)).toEqual([]);
  });
});

describe("SecretGuard.unstored (EPIC-P97)", () => {
  const value = "Schlehe-9920-Ried";

  it("schlägt einen Namen vor und nennt nie den Wert", () => {
    const guard = new SecretGuard();
    expect(guard.unstored(`Sudo pw ist ${value}`, { fromUser: true })).toEqual(["SUDO_PASSWORD"]);
    expect(guard.unstored(`printf '${value}\\n' | sudo -S id`)).toEqual(["SUDO_PASSWORD"]);
    expect(guard.unstored(`SERVER_PASSWORD=${value} ./start`)).toEqual(["SERVER_PASSWORD"]);
    expect(guard.unstored(`sshpass -p ${value} ssh host`)).toEqual(["SSH_PASSWORD"]);
    expect(guard.unstored(["ghp_", "a1B2".repeat(10)].join(""))).toEqual(["GITHUB_TOKEN"]);
  });

  it("schweigt zu hinterlegten Werten und bei Ausgaben zu Zuweisungen im Programmtext", () => {
    const guard = new SecretGuard();
    guard.protect(value);
    expect(guard.unstored(`SERVER_PASSWORD=${value}`)).toEqual([]);
    expect(new SecretGuard().unstored(`SERVER_PASSWORD=${value}`, { tokensOnly: true })).toEqual([]);
    expect(new SecretGuard().unstored("Das Passwort ist falsch", { fromUser: true })).toEqual([]);
  });
});
