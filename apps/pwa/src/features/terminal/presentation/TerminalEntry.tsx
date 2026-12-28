import { useEffect, useState } from "preact/hooks";
import { Button } from "../../../shared/ui/index.ts";
import { t, tTerminal } from "../i18n.ts";

type Page = typeof import("./TerminalPage.tsx").TerminalPage;

export function TerminalPage() {
  const [page, setPage] = useState<Page | "failed" | null>(null);
  useEffect(() => {
    let active = true;
    void import("./TerminalPage.tsx").then(
      (module) => { if (active) setPage(() => module.TerminalPage); },
      () => { if (active) setPage("failed"); },
    );
    return () => { active = false; };
  }, []);

  if (page === null) return <p role="status">{t("common.loading")}</p>;
  // Nach einem Update kann der alte Chunk fehlen. Neu laden holt auch den neuen Einstieg.
  if (page === "failed") return (
    <div role="alert">
      <p>{tTerminal("terminal.load_failed")}</p>
      <Button onClick={() => location.reload()}>{tTerminal("terminal.reload")}</Button>
    </div>
  );
  const Loaded = page;
  return <Loaded />;
}
