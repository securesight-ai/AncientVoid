interface DesktopFocus {
  id: string;
  app: string;
  title: string;
  revision: number;
}

export interface CompanionState {
  name: string;
  backend: string;
  focus: DesktopFocus | null;
  locked: boolean;
  paused: boolean;
  blocked: string | null;
  version: string;
  lastSeen: string;
  online: boolean;
}

export interface DesktopAction {
  id: string;
  companion: string;
  kind: "insert" | "replace" | "key";
  inputMode: "keystroke" | "targeted-paste";
  key: string | null;
  textLength: number;
  target: { id: string; revision: number; app: string; title: string };
  status:
    | "pending"
    | "delivered"
    | "running"
    | "done"
    | "failed"
    | "refused"
    | "cancelled"
    | "expired"
    | "uncertain";
  detail: string | null;
  typedChars: number;
  createdAt: string;
}

export interface DesktopActionBody {
  companion: string;
  kind: "insert" | "replace" | "key";
  inputMode?: "keystroke" | "targeted-paste";
  text?: string;
  key?: string;
  target: { id: string; revision: number };
}

export interface DesktopClient {
  state: () => Promise<{ companions: CompanionState[]; actions: DesktopAction[] }>;
  action: (body: DesktopActionBody) => Promise<DesktopAction>;
  cancel: (id: string) => Promise<DesktopAction>;
}
