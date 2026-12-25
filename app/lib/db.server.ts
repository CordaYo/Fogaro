import { mkdirSync } from "node:fs";
import path from "node:path";
import { migrar } from "./migrar.server.ts";

export interface Consultas {
  q<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T[]>;
}
export interface Db extends Consultas {
  tx<T>(fn: (c: Consultas) => Promise<T>): Promise<T>;
  script(sql: string): Promise<void>;
  cerrar(): Promise<void>;
}

/** Postgres embebido. `carpeta` vacía significa solo en memoria (pruebas). */
export async function abrirLocal(carpeta?: string): Promise<Db> {
  const { PGlite } = await import("@electric-sql/pglite");
  if (carpeta) mkdirSync(path.dirname(carpeta), { recursive: true });
  const pg = await PGlite.create(carpeta);
  return {
    q: async (sql, params) => (await pg.query(sql, params as never)).rows as never,
    tx: (fn) => pg.transaction((t) => fn({ q: async (sql, params) => (await t.query(sql, params as never)).rows as never })) as never,
    script: async (sql) => void (await pg.exec(sql)),
    cerrar: () => pg.close(),
  };
}

/** Postgres real: Supabase u otro proveedor. */
export async function abrirPostgres(url: string): Promise<Db> {
  const { default: postgres } = await import("postgres");
  const sql = postgres(url, { max: 10, onnotice: () => {} });
  return {
    q: async (s, params) => (await sql.unsafe(s, (params ?? []) as never)) as never,
    tx: (fn) => sql.begin((t) => fn({ q: async (s, params) => (await t.unsafe(s, (params ?? []) as never)) as never })) as never,
    script: async (s) => void (await sql.unsafe(s)),
    cerrar: () => sql.end(),
  };
}

// Se guarda en globalThis para que la recarga en caliente no abra la base dos veces.
const global = globalThis as { __fogaroDb?: Promise<Db> };

export function obtenerDb(): Promise<Db> {
  global.__fogaroDb ??= iniciar().catch((e) => {
    global.__fogaroDb = undefined;
    throw e;
  });
  return global.__fogaroDb;
}

async function iniciar(): Promise<Db> {
  const url = process.env.DATABASE_URL;
  // En un entorno real las migraciones se corren a mano con `npm run db:migrar`.
  if (url) return abrirPostgres(url);
  if (!import.meta.env.DEV) throw new Error("Falta DATABASE_URL. La base local solo se usa en desarrollo.");
  const db = await abrirLocal(path.resolve(process.env.FOGARO_DATOS ?? ".data", "base"));
  await migrar(db);
  const { sembrarDemo } = await import("../../db/demo/sembrar.ts");
  await sembrarDemo(db);
  return db;
}
