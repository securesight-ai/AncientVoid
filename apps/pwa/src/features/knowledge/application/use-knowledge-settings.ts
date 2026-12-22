import { useEffect, useState } from "preact/hooks";
import type { KnowledgeAuthKind, KnowledgeSourceView } from "@ancientvoid/contracts";
import { useKnowledgeFrame } from "./frame-context.ts";

/** EPIC-P74 T74.6a: Quellen anbinden, ändern, prüfen, löschen; das Geheimnis ist write-only. */
export function useKnowledgeSettings() {
  const knowledgeFrame = useKnowledgeFrame();
  const [sources, setSources] = useState<KnowledgeSourceView[] | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const [edit, setEdit] = useState<KnowledgeSourceView | null>(null);
  const [label, setLabel] = useState("");
  const [url, setUrl] = useState("");
  const [authKind, setAuthKind] = useState<KnowledgeAuthKind>("bearer");
  const [header, setHeader] = useState("");
  const [secret, setSecret] = useState("");
  const [dropSecret, setDropSecret] = useState(false);


  const reload = () =>
    knowledgeFrame
      .api.knowledgeSources()
      .then((r) => setSources(r.sources))
      .catch(() => setSources(null));

  useEffect(() => {
    void reload();
  }, []);

  /** Jeder Fehlschlag zeigt die Meldung — der neue Status der Quelle kommt mit dem Neuladen. */
  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setMessage(null);
    try {
      await fn();
    } catch (err) {
      setMessage({ ok: false, text: err instanceof Error ? err.message : "fehlgeschlagen" });
    } finally {
      setBusy(false);
      void reload();
    }
  };

  const resetForm = () => (setEdit(null), setLabel(""), setUrl(""), setAuthKind("bearer"), setHeader(""), setSecret(""), setDropSecret(false));

  const startEdit = (s: KnowledgeSourceView) => {
    setEdit(s);
    setLabel(s.label);
    setUrl(s.url);
    setAuthKind(s.auth.kind);
    setHeader(s.auth.header ?? "");
    setSecret("");
    setDropSecret(false);
  };

  const save = () =>
    run(async () => {
      const body = {
        label: label.trim(),
        url: url.trim(),
        auth: authKind === "header" ? { kind: authKind, header: header.trim() } : { kind: authKind },
        ...(dropSecret ? { secret: null } : secret.trim() ? { secret: secret.trim() } : {}),
        ...(edit ? { tools: edit.tools } : {}),
      };
      if (edit) await knowledgeFrame.api.updateKnowledgeSource(edit.id, body);
      else await knowledgeFrame.api.addKnowledgeSource(body);
      setMessage({ ok: true, text: edit ? "Quelle geändert." : "Quelle angelegt — jetzt „Prüfen“." });
      resetForm();
    });

  const probe = (s: KnowledgeSourceView) =>
    run(async () => {
      const r = await knowledgeFrame.api.probeKnowledgeSource(s.id);
      setMessage({ ok: true, text: `${s.label}: ${r.overview.summary}` });
    });

  const remove = (s: KnowledgeSourceView) =>
    run(async () => {
      await knowledgeFrame.api.removeKnowledgeSource(s.id);
      setMessage({ ok: true, text: "Quelle gelöscht." });
    });

  return { sources, message, busy, edit, label, setLabel, url, setUrl, authKind, setAuthKind, header, setHeader, secret, setSecret, dropSecret, setDropSecret, resetForm, startEdit, save, probe, remove };
}
