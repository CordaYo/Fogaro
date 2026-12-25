import { NIVELES, type Nivel } from "../lib/catalogos.ts";
import type { Consultas, Db } from "../lib/db.server.ts";

export interface Etiqueta {
  id: string;
  nombre: string;
  tipo: "fuego" | "alimento" | "contenido";
}
export type Accion = "probar" | "guardar" | "comentar" | "brasa" | "abrir" | "no_interesa";

/** Valores iniciales de juicio. Se ajustan cuando existan datos de uso. */
export const PUNTOS: Record<Accion, number> = { probar: 5, guardar: 4, comentar: 3, brasa: 2, abrir: 1, no_interesa: -4 };
export const PUNTOS_RESPUESTA = 3;
export const VIDA_MEDIA_DIAS = 30;

/** Puntaje al día de hoy: pierde la mitad de su peso cada 30 días sin señales nuevas. */
const VIGENTE = `i.puntaje * power(0.5, extract(epoch from (now() - i.actualizado_en)) / (86400.0 * ${VIDA_MEDIA_DIAS}))`;

export const etiquetas = (db: Consultas) => db.q<Etiqueta>("select id, nombre, tipo from etiqueta order by tipo, orden");

export async function leerIntereses(db: Consultas, perfilId: string): Promise<Map<string, number>> {
  const filas = await db.q<{ etiqueta_id: string; p: number }>(`select i.etiqueta_id, (${VIGENTE})::float8 p from interes i where i.perfil_id = $1`, [perfilId]);
  return new Map(filas.map((f) => [f.etiqueta_id, Number(f.p)]));
}

export async function elegidas(db: Consultas, perfilId: string): Promise<string[]> {
  return (await db.q<{ etiqueta_id: string }>("select etiqueta_id from interes where perfil_id = $1 and origen = 'respuesta'", [perfilId])).map((x) => x.etiqueta_id);
}

export async function leerNivel(db: Consultas, perfilId: string): Promise<Nivel | null> {
  return (await db.q<{ nivel: Nivel | null }>("select nivel from perfil where id = $1", [perfilId]))[0]?.nivel ?? null;
}

/** Guarda las respuestas. Lo que la persona desmarca se borra; lo aprendido en otros temas se conserva. */
export async function responder(db: Db, perfilId: string, ids: string[], nivel: Nivel | null = null): Promise<void> {
  const validas = new Set((await etiquetas(db)).map((e) => e.id));
  const lista = JSON.stringify([...new Set([...ids, ...(nivel ? [NIVELES[nivel].etiqueta] : [])])].filter((i) => validas.has(i)));
  await db.tx(async (t) => {
    await t.q("update perfil set nivel = $2 where id = $1", [perfilId, nivel]);
    await t.q("delete from interes where perfil_id = $1 and origen = 'respuesta' and not (etiqueta_id in (select jsonb_array_elements_text(($2::text)::jsonb)))", [perfilId, lista]);
    await t.q(
      `insert into interes as i (perfil_id, etiqueta_id, puntaje, origen)
       select $1::uuid, e, $3::float8, 'respuesta' from jsonb_array_elements_text(($2::text)::jsonb) e
       on conflict (perfil_id, etiqueta_id) do update set puntaje = greatest(${VIGENTE}, excluded.puntaje), origen = 'respuesta', actualizado_en = now()`,
      [perfilId, lista, PUNTOS_RESPUESTA],
    );
    await t.q("delete from visita_inicio where perfil_id = $1", [perfilId]);
  });
}

export async function reiniciar(db: Db, perfilId: string): Promise<void> {
  await db.tx(async (t) => {
    await t.q("delete from interes where perfil_id = $1", [perfilId]);
    await t.q("delete from senal where perfil_id = $1", [perfilId]);
    await t.q("delete from visita_inicio where perfil_id = $1", [perfilId]);
  });
}

async function sumar(db: Consultas, perfilId: string, publicacionId: string, puntos: number): Promise<void> {
  await db.q(
    `insert into interes as i (perfil_id, etiqueta_id, puntaje, origen)
     select $1::uuid, e.etiqueta_id, $3::float8, 'uso' from publicacion_etiqueta e where e.publicacion_id = $2::uuid order by e.etiqueta_id
     on conflict (perfil_id, etiqueta_id) do update set puntaje = ${VIGENTE} + excluded.puntaje, actualizado_en = now()`,
    [perfilId, publicacionId, puntos],
  );
}

/** Registra una señal. Repetirla no vuelve a sumar, y lo propio no cuenta. */
export async function registrarSenal(db: Consultas, perfilId: string, publicacionId: string, accion: Accion): Promise<void> {
  const nueva = await db.q(
    `insert into senal (perfil_id, publicacion_id, accion)
     select $1::uuid, id, $3::text from publicacion where id = $2::uuid and autor_id <> $1::uuid
     on conflict do nothing returning accion`,
    [perfilId, publicacionId, accion],
  );
  if (nueva.length) await sumar(db, perfilId, publicacionId, PUNTOS[accion]);
}

export async function quitarSenal(db: Consultas, perfilId: string, publicacionId: string, accion: Accion): Promise<void> {
  const era = await db.q("delete from senal where perfil_id = $1 and publicacion_id = $2 and accion = $3 returning accion", [perfilId, publicacionId, accion]);
  if (era.length) await sumar(db, perfilId, publicacionId, -PUNTOS[accion]);
}
