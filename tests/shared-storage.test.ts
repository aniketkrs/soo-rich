import { describe, expect, it } from "vitest";
import { resolveDbConfig } from "@/db";

describe("optional shared demo storage", () => {
  it("does not use an ambient database URL without explicit opt-in", () => {
    expect(resolveDbConfig({ DATABASE_URL: "postgresql://synthetic@db.invalid/test" })).toEqual({backend: "pglite"});
    expect(resolveDbConfig({SOO_DATABASE_MODE: "pglite", DATABASE_URL: "postgresql://synthetic@db.invalid/test"})).toEqual({backend: "pglite"});
  });
  it("accepts only explicitly selected TLS PostgreSQL", () => {
    const url = "postgresql://synthetic:placeholder@example.invalid/demo?sslmode=require";
    expect(resolveDbConfig({SOO_DATABASE_MODE: "postgres", DATABASE_URL:url})).toEqual({backend:"postgres",url});
    expect(() => resolveDbConfig({SOO_DATABASE_MODE: "postgres"})).toThrow("PostgreSQL mode requires DATABASE_URL.");
    expect(() => resolveDbConfig({SOO_DATABASE_MODE: "unknown"})).toThrow("SOO_DATABASE_MODE");
    expect(() => resolveDbConfig({SOO_DATABASE_MODE: "postgres",DATABASE_URL:"https://not-postgres.invalid/demo"})).toThrow("TLS-enabled DATABASE_URL");
    expect(() => resolveDbConfig({SOO_DATABASE_MODE: "postgres",DATABASE_URL:"postgresql://synthetic@db.invalid/demo?sslmode=disable"})).toThrow("TLS-enabled DATABASE_URL");
  });
  it("redacts malformed secret strings from validation error", () => {
    const fakeSecret = "synthetic-fake-password";
    let message = "";
    try {
      resolveDbConfig({SOO_DATABASE_MODE: "postgres", DATABASE_URL:`postgresql://${fakeSecret}`});
    } catch(error) {
      message = String(error);
    }
    expect(message).toContain("TLS-enabled DATABASE_URL");
    expect(message).not.toContain(fakeSecret);
  });
});
