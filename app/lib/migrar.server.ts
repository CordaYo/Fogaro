import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import type { Db } from "./db.server.ts";

/** Aplica en orden los archivos .sql pendientes. Cada uno corre completo o no corre. */
export async function migrar(db: Db, carpeta = path.resolve("db/migraciones")): Promise<string[]> {
  await db.script("create table if not exists migracion (nombre text primary key, aplicada_en timestamptz not null default now()); alter table migracion enable row level security;");
  const hechas = new Set((await db.q<{ nombre: string }>("select nombre from migracion")).map((m) => m.nombre));
  const nuevas = (await readdir(carpeta)).filter((f) => f.endsWith(".sql") && !hechas.has(f)).sort();
  for (const nombre of nuevas) {
    if (!/^[\w.-]+$/.test(nombre)) throw new Error(`Nombre de migración no válido: ${nombre}`);
    const sql = await readFile(path.join(carpeta, nombre), "utf8");
    // Postgres ejecuta un texto con varias instrucciones como una sola transacción.
    await db.script(`${sql}\ninsert into migracion (nombre) values ('${nombre}');`);
  }
  return nuevas;
}
