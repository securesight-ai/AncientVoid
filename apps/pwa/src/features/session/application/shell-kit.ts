/**
 * T112.102g — was die Session von der Shell braucht (Quellen-Chips, Befehlsfelder, Ebenen,
 * Kürzel, Ablage). Eigentümer ist `app/`; verdrahtet wird über den Frame.
 */
import { sessionShell } from "./frame.ts";
import type { SessionShellKit, SourceRef } from "./ports.ts";

export type { SourceRef };

export const addSource: SessionShellKit["addSource"] = (target, ref) => sessionShell().addSource(target, ref);
export const sourcesOf: SessionShellKit["sourcesOf"] = (target) => sessionShell().sourcesOf(target);
export const sourcesBlock: SessionShellKit["sourcesBlock"] = (sources) => sessionShell().sourcesBlock(sources);
export const consumeSources: SessionShellKit["consumeSources"] = (target, submitted) => sessionShell().consumeSources(target, submitted);
export const subscribeSourceJump: SessionShellKit["subscribeSourceJump"] = (fn) => sessionShell().subscribeSourceJump(fn);
export const getHere: SessionShellKit["getHere"] = () => sessionShell().getHere();
export const setHere: SessionShellKit["setHere"] = (next) => sessionShell().setHere(next);
export const registerField: SessionShellKit["registerField"] = (id, handle) => sessionShell().registerField(id, handle);
export const touchField: SessionShellKit["touchField"] = (id) => sessionShell().touchField(id);
export const registerShortcut: SessionShellKit["registerShortcut"] = (id, handler) => sessionShell().registerShortcut(id, handler);
export const openLayer: SessionShellKit["openLayer"] = (kind) => sessionShell().openLayer(kind);
export const copyIntoShelf: SessionShellKit["copyIntoShelf"] = (text, origin) => sessionShell().copyIntoShelf(text, origin);
