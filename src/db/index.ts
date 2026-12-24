import { drizzle as drizzlePglite, type PgliteDatabase } from "drizzle-orm/pglite";
import { PGlite } from "@electric-sql/pglite";
import path from "node:path";
import fs from "node:fs";
import * as schema from "./schema";
import { BOOTSTRAP_SQL_STATEMENTS } from "./bootstrap-sql";
import { currentSheetDb, sheetsEnabled } from "./sheets";
import { isDeployed } from "@/lib/deploy";

export type AppDb = PgliteDatabase<typeof schema>;

type GlobalDbState = {
  db?: AppDb;
  pglite?: PGlite;
  readyPromise?: Promise<void>;
  backend?: "pglite";
};

const g = globalThis as typeof globalThis & { __soorichDb?: GlobalDbState };
if (!g.__soorichDb) g.__soorichDb = {};

export function getDbBackend(): "pglite" | "sheets" {
  return sheetsEnabled() ? "sheets" : "pglite";
}

/** True when data does not outlive the server copy: tests, and any deployment (its disk is temporary). */
export function usesTemporaryStorage(): boolean {
  return !sheetsEnabled() && (process.env.NODE_ENV === "test" || isDeployed());
}

function initDb(): AppDb {
  const state = g.__soorichDb!;
  if (state.db) return state.db;

  // Embedded Postgres (PGlite), no Docker or external database needed.
  // On the Mac it is saved in data/pglite. On a deployment it lives in memory: each server copy
  // starts with the demo data and loses new sign-ups when it is recycled (see usesTemporaryStorage).
  let target = "memory://";
  if (!usesTemporaryStorage()) {
    const dataDir = path.join(process.cwd(), "data", "pglite");
    fs.mkdirSync(dataDir, { recursive: true });
    target = dataDir;
  }
  const client = new PGlite(target);
  state.pglite = client;
  state.db = drizzlePglite(client, { schema });
  state.backend = "pglite";
  return state.db;
}

export function getDb(): AppDb {
  return sheetsEnabled() ? currentSheetDb() : initDb();
}

export async function ensureDbReady(): Promise<AppDb> {
  if (sheetsEnabled()) return currentSheetDb();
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
