import { db } from "../infrastructure/db.ts";
import { routes } from "../presentation/routes.ts";
export const use = { db, routes };
