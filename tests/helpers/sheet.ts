import { SHEET_TABLES, withSheetScope } from "@/db/sheets";

type Row = Record<string, unknown>;
type Reply = Record<string, unknown>;

/** In-memory stand-in for the Apps Script web app: one lease, revision checks, and a recorded mail action. */
export function fakeSheet({ onSend = () => ({ ok: true, accepted: true }) as Reply } = {}) {
  let revision = 0, token: string | undefined, busyReplies = 0;
  let tables = Object.fromEntries(SHEET_TABLES.map((n) => [n, []])) as Record<string, Row[]>;
  const sends: Row[] = [], actions: string[] = [];
  const transport = async (data: Row): Promise<Reply> => {
    actions.push(String(data.action));
    if (busyReplies > 0) { busyReplies--; return { ok: false, code: "busy" }; }
    switch (data.action) {
      case "read": return { ok: true, revision, tables: structuredClone(tables) };
      case "acquire":
        if (token) return { ok: false, code: "busy" };
        token = "aaaaaaaa-0000-0000-0000-000000000001";
        return { ok: true, revision, tables: structuredClone(tables), token };
      case "release": token = undefined; return { ok: true };
      case "commit":
        if (data.token !== token || data.revision !== revision) return { ok: false, code: "conflict" };
        tables = structuredClone(data.tables as typeof tables);
        return { ok: true, revision: ++revision };
      case "send_owner_demo_email": sends.push(data); return onSend();
      default: throw Error("unexpected action");
    }
  };
  return {
    sends, actions, transport,
    rows: () => tables,
    stayBusyFor: (replies: number) => { busyReplies = replies; },
    write: <T>(work: () => Promise<T>) => withSheetScope({ write: true, transport }, work),
    read: <T>(work: () => Promise<T>, shared = false) => withSheetScope({ write: false, transport, shared }, work),
  };
}
