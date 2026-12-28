import { FormatterSettings, type FormatterView } from "@ancientvoid/contracts";
import type { FastifyInstance } from "fastify";

/** EPIC-P128 T128.22: welcher Formatter je Sprache gilt. Liegt unter `/api/settings`, also ändert es nur ein Mensch. */
export function registerFormatterRoutes(app: FastifyInstance, { formatters }: { formatters: { view(): Promise<FormatterView>; save(next: FormatterSettings): void } }): void {
  app.get("/api/settings/formatters", async (): Promise<FormatterView> => formatters.view());
  app.put("/api/settings/formatters", async (req, reply) => {
    const body = FormatterSettings.safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: "Ungültige Formatter-Einstellungen" });
    formatters.save(body.data);
    return formatters.view();
  });
}
