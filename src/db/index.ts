import { drizzle as drizzlePglite, type PgliteDatabase } from "drizzle-orm/pglite";
import { PGlite } from "@electric-sql/pglite";
import path from "node:path";
import fs from "node:fs";
import * as schema from "./schema";
import { BOOTSTRAP_SQL_STATEMENTS } from "./bootstrap-sql";

export type AppDb = PgliteDatabase<typeof schema>;

type GlobalDbState = {
  db?: AppDb;
  pglite?: PGlite;
  readyPromise?: Promise<void>;
  backend?: "pglite";
};

const g = globalThis as typeof globalThis & { __soorichDb?: GlobalDbState };
if (!g.__soorichDb) g.__soorichDb = {};

export function getDbBackend(): "pglite" {
  return "pglite";
}

function initDb(): AppDb {
  const state = g.__soorichDb!;
  if (state.db) return state.db;

  // Embedded Postgres (PGlite) for local dev/demo without requiring Docker or external DB
  const dataDir = path.join(process.cwd(), "data", "pglite");
  fs.mkdirSync(dataDir, { recursive: true });
  const client = new PGlite(process.env.NODE_ENV === "test" ? "memory://" : dataDir);
  state.pglite = client;
  state.db = drizzlePglite(client, { schema });
  state.backend = "pglite";
  return state.db;
}

export function getDb(): AppDb {
  return initDb();
}

export async function ensureDbReady(): Promise<AppDb> {
  const state = g.__soorichDb!;
  const db = initDb();
  if (!state.readyPromise) {
    state.readyPromise = (async () => {
      if (state.pglite) {
        await state.pglite.waitReady;
        for (const stmt of BOOTSTRAP_SQL_STATEMENTS) {
          await state.pglite.exec(stmt);
        }
      }
    })().catch((err) => {
      state.readyPromise = undefined;
      throw err;
    });
  }
  await state.readyPromise;
  return db;
}

export { schema };
