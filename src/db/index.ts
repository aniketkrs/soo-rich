import { drizzle as drizzlePglite } from "drizzle-orm/pglite";
import { drizzle as drizzlePostgres } from "drizzle-orm/postgres-js";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { PGlite } from "@electric-sql/pglite";
import postgres, { type Sql } from "postgres";
import path from "node:path";
import fs from "node:fs";
import * as schema from "./schema";
import { BOOTSTRAP_SQL_STATEMENTS } from "./bootstrap-sql";
import { isDeployed } from "@/lib/deploy";

// Only the common PostgreSQL query API is exposed; no caller relies on the
// driver's raw response type or client. Both drivers implement transactions.
export type AppDb = PgDatabase<PgQueryResultHKT, typeof schema>;
type DbBackend = "pglite" | "postgres";
type DbConfig = { backend: "pglite" } | { backend: "postgres"; url: string };

export function resolveDbConfig(env: Record<string, string | undefined> = process.env): DbConfig {
  const mode = env.SOO_DATABASE_MODE?.trim() || "pglite";
  if (mode === "pglite") return { backend: "pglite" };
  if (mode !== "postgres") throw new Error("SOO_DATABASE_MODE must be pglite or postgres.");
  const url = env.DATABASE_URL?.trim();
  if (!url) throw new Error("PostgreSQL mode requires DATABASE_URL.");
  try {
    const parsed = new URL(url);
    if (!["postgres:", "postgresql:"].includes(parsed.protocol) || !parsed.hostname || parsed.pathname === "/" || !parsed.pathname || !parsed.username) throw new Error();
    // Do not allow plaintext connection options on the shared hosted adapter.
    const sslmode = parsed.searchParams.get("sslmode");
    if (sslmode && !["require", "verify-ca", "verify-full"].includes(sslmode)) throw new Error();
  } catch {
    // Never include a connection string in an exception or log.
    throw new Error("PostgreSQL mode requires a valid TLS-enabled DATABASE_URL.");
  }
  return { backend: "postgres", url };
}

type GlobalDbState = {
  db?: AppDb;
  pglite?: PGlite;
  postgres?: Sql;
  readyPromise?: Promise<void>;
  backend?: DbBackend;
};

const g = globalThis as typeof globalThis & { __soorichDb?: GlobalDbState };
if (!g.__soorichDb) g.__soorichDb = {};

export function getDbBackend(): DbBackend {
  return g.__soorichDb!.backend ?? resolveDbConfig().backend;
}

/** PGlite is durable only on the local Mac. Explicit PostgreSQL survives instances. */
export function usesTemporaryStorage(): boolean {
  return getDbBackend() === "pglite" && (process.env.NODE_ENV === "test" || isDeployed());
}

function initDb(): AppDb {
  const state = g.__soorichDb!;
  if (state.db) return state.db;
  const config = resolveDbConfig();

  if (config.backend === "postgres") {
    // An opt-in, isolated PostgreSQL database only. Pooler-compatible,
    // bounded connections per server instance, verified TLS, no fallback.
    const client = postgres(config.url, {
      ssl: "verify-full", prepare: false, max: 2, connect_timeout: 10, idle_timeout: 20,
      connection: { application_name: "soo-rich-demo" },
    });
    state.postgres = client;
    state.db = drizzlePostgres(client, { schema });
    state.backend = "postgres";
    return state.db;
  }

  // Default: embedded PostgreSQL, no external database required.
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
      } else if (state.postgres) {
        // Atomic first-time schema initialization. Advisory transaction lock
        // serializes simultaneous cold starts across independent instances.
        await state.postgres.begin(async tx => {
          await tx.unsafe("select pg_advisory_xact_lock(1834903721)");
          for (const stmt of BOOTSTRAP_SQL_STATEMENTS) await tx.unsafe(stmt);
        });
      }
    })().catch(err => {
      state.readyPromise = undefined;
      // Do not expose driver details, credentials, or fall back to ephemeral data.
      if (state.backend === "postgres") throw new Error("Shared PostgreSQL initialization failed.");
      throw err;
    });
  }
  await state.readyPromise;
  return db;
}

export { schema };
