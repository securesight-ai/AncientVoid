import type { AutomationSkipReason } from "@ancientvoid/contracts";

export function mapLaunchFailure(message: string): AutomationSkipReason {
  if (/bereits eine andere AncientVoid-Session|lease/i.test(message)) return "lease";
  if (/budget|quota|usage|kontingent/i.test(message)) return "quota";
  if (/policy|erlaubt|permission|denied|403|401|login|anmeld|auth/i.test(message)) return "auth";
  return "host_down";
}

/** Ein `host_down` aus diesen Meldungen ist sicher; alle anderen sind ohne Referenz unklar (ADR-0072). */
export function launchFailureCertain(message: string): boolean {
  return /braucht ein Git-Projekt|nicht lesbar|ohne benutzbaren Arbeitsbaum|ENOENT|unknown adapter/i.test(message);
}
