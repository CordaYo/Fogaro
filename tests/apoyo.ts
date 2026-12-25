import { randomUUID } from "node:crypto";
import { abrirLocal, abrirPostgres, type Db } from "../app/lib/db.server.ts";
import type { Almacen, FotoLista } from "../app/lib/fotos.server.ts";
import { migrar } from "../app/lib/migrar.server.ts";
import { type Borrador, publicar } from "../app/modulos/contenido.server.ts";
import { crearPerfil } from "../app/modulos/identidad.server.ts";

/** Base vacía. Con FOGARO_PG_PRUEBAS se usa un Postgres real y cada archivo crea su propia base. */
export async function baseVacia(): Promise<Db> {
  const url = process.env.FOGARO_PG_PRUEBAS;
  if (!url) {
    const db = await abrirLocal();
    await migrar(db);
    return db;
  }
  const nombre = `fogaro_prueba_${randomUUID().slice(0, 8)}`;
  const admin = await abrirPostgres(url);
  await admin.script(`create database ${nombre}`);
  const u = new URL(url);
  u.pathname = `/${nombre}`;
  const db = await abrirPostgres(u.toString());
  await migrar(db);
  return { ...db, cerrar: async () => { await db.cerrar(); await admin.script(`drop database ${nombre}`); await admin.cerrar(); } };
}

export function almacenMemoria(): Almacen & { datos: Map<string, Buffer> } {
  const datos = new Map<string, Buffer>();
  return { datos, guardar: async (n, d) => void datos.set(n, d), leer: async (n) => datos.get(n) ?? null, borrar: async (n) => void datos.delete(n) };
}

export async function persona(db: Db, nickname: string): Promise<string> {
  const [c] = await db.q<{ id: string }>("insert into cuenta (correo_norm) values ($1) returning id", [`${nickname}@ejemplo.invalid`]);
  await crearPerfil(db, c!.id, { nickname, bio: "", mayor: true, normas: true });
  return c!.id;
}

export const borrador = (b: Partial<Borrador> = {}): Borrador => ({
  tipo: "receta", titulo: "Receta de prueba", texto: "", visibilidad: "comunidad", etiquetas: [], pasos: "Un paso.", ingredientes: "", pesoG: null, fuego: null, minutos: null, reposo: null, ...b,
});
export const fotoFalsa = (): FotoLista => ({ id: randomUUID(), ancho: 100, alto: 80 });
export const nueva = async (db: Db, autor: string, b: Partial<Borrador> = {}, fotos: FotoLista[] = []) => (await publicar(db, autor, borrador(b), fotos, randomUUID())).id;
