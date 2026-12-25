import { RESULTADOS, type Resultado } from "../lib/catalogos.ts";
import type { Consultas, Db } from "../lib/db.server.ts";
import { ErrorDeUso, noExiste } from "../lib/errores.ts";
import { esId } from "../lib/texto.ts";
import { quitarSenal, registrarSenal } from "./intereses.server.ts";

/** Se puede interactuar solo con lo publicado y visible. Lo oculto se lee, pero no se responde. */
async function abierta(t: Consultas, quien: string, id: string): Promise<{ autor_id: string; tipo: string }> {
  const [p] = esId(id) ? await t.q<{ autor_id: string; tipo: string }>("select autor_id, tipo from publicaciones_visibles($1::uuid) where id = $2::uuid", [quien, id]) : [];
  if (!p) throw noExiste();
  return p;
}

async function avisar(t: Consultas, para: string, de: string, tipo: string, publicacionId: string, detalle = ""): Promise<void> {
  if (para === de) return;
  await t.q("insert into aviso (destinatario_id, actor_id, tipo, publicacion_id, detalle) select $1, $2, $3, $4, $5 where not hay_bloqueo($1::uuid, $2::uuid)", [para, de, tipo, publicacionId, detalle.slice(0, 140)]);
}

export async function darBrasa(db: Db, quien: string, id: string, poner: boolean): Promise<void> {
  await db.tx(async (t) => {
    const p = await abierta(t, quien, id);
    if (poner) {
      const nueva = await t.q("insert into brasa (publicacion_id, perfil_id) values ($1, $2) on conflict do nothing returning perfil_id", [id, quien]);
      if (nueva.length) await avisar(t, p.autor_id, quien, "brasa", id);
      await registrarSenal(t, quien, id, "brasa");
    } else {
      await t.q("delete from brasa where publicacion_id = $1 and perfil_id = $2", [id, quien]);
      await t.q("delete from aviso where tipo = 'brasa' and publicacion_id = $1 and actor_id = $2", [id, quien]);
      await quitarSenal(t, quien, id, "brasa");
    }
  });
}

export async function guardar(db: Db, quien: string, id: string, poner: boolean): Promise<void> {
  await db.tx(async (t) => {
    if (poner) {
      await abierta(t, quien, id);
      await t.q("insert into guardado (perfil_id, publicacion_id) values ($1, $2) on conflict do nothing", [quien, id]);
      await registrarSenal(t, quien, id, "guardar");
    } else if (esId(id)) {
      await t.q("delete from guardado where perfil_id = $1 and publicacion_id = $2", [quien, id]);
      await quitarSenal(t, quien, id, "guardar");
    }
  });
}

export async function noInteresa(db: Db, quien: string, id: string, poner: boolean): Promise<void> {
  await db.tx(async (t) => {
    await abierta(t, quien, id);
    await (poner ? registrarSenal : quitarSenal)(t, quien, id, "no_interesa");
  });
}

export async function comentar(db: Db, quien: string, id: string, texto: string, respuestaA: string | null, clave: string): Promise<void> {
  const limpio = texto.trim();
  if (!limpio) throw new ErrorDeUso("Escribe algo antes de enviar.", { campo: "texto" });
  if (limpio.length > 1000) throw new ErrorDeUso("Usa hasta 1.000 caracteres.", { campo: "texto" });
  await db.tx(async (t) => {
    const p = await abierta(t, quien, id);
    let padre: { id: string; autor_id: string; raiz: string } | undefined;
    if (respuestaA) {
      if (esId(respuestaA))
        [padre] = await t.q("select id, autor_id, coalesce(respuesta_a, id) raiz from comentarios_visibles($1::uuid) where id = $2::uuid and publicacion_id = $3::uuid", [quien, respuestaA, id]);
      if (!padre) throw new ErrorDeUso("El comentario que respondías ya no está disponible.", { estado: 404 });
    }
    // Las respuestas quedan siempre en un solo nivel.
    const nuevo = await t.q("insert into comentario (publicacion_id, autor_id, respuesta_a, texto, clave_envio) values ($1, $2, $3, $4, $5) on conflict (autor_id, clave_envio) do nothing returning id", [id, quien, padre?.raiz ?? null, limpio, clave]);
    if (!nuevo.length) return;
    if (padre) await avisar(t, padre.autor_id, quien, "respuesta", id, limpio);
    if (padre?.autor_id !== p.autor_id) await avisar(t, p.autor_id, quien, "comentario", id, limpio);
    await registrarSenal(t, quien, id, "comentar");
  });
}

export async function eliminarComentario(db: Consultas, quien: string, comentarioId: string): Promise<void> {
  if (esId(comentarioId)) await db.q("update comentario set estado = 'eliminado' where id = $1 and autor_id = $2 and estado = 'visible'", [comentarioId, quien]);
}

export async function probar(db: Db, quien: string, id: string, resultado: string, nota: string): Promise<void> {
  if (!Object.hasOwn(RESULTADOS, resultado)) throw new ErrorDeUso("Elige cómo te fue.", { campo: "resultado" });
  if (nota.trim().length > 300) throw new ErrorDeUso("Usa hasta 300 caracteres.", { campo: "nota" });
  await db.tx(async (t) => {
    const p = await abierta(t, quien, id);
    if (p.tipo !== "receta") throw new ErrorDeUso("Solo las recetas se pueden probar.");
    if (p.autor_id === quien) throw new ErrorDeUso("Esta receta es tuya. Espera a que otros la prueben.");
    const antes = await t.q("select 1 from prueba where publicacion_id = $1 and perfil_id = $2", [id, quien]);
    await t.q("insert into prueba (publicacion_id, perfil_id, resultado, nota) values ($1, $2, $3, $4) on conflict (publicacion_id, perfil_id) do update set resultado = excluded.resultado, nota = excluded.nota, creada_en = now()", [id, quien, resultado, nota.trim()]);
    if (!antes.length) await avisar(t, p.autor_id, quien, "prueba", id, RESULTADOS[resultado as Resultado]);
    await registrarSenal(t, quien, id, "probar");
  });
}

export async function abrir(db: Consultas, quien: string, id: string): Promise<void> {
  await registrarSenal(db, quien, id, "abrir");
}

export interface Aviso {
  id: string;
  tipo: "comentario" | "respuesta" | "prueba" | "brasa" | "moderacion";
  actor: string | null;
  otras: number;
  publicacionId: string | null;
  titulo: string;
  detalle: string;
  nuevo: boolean;
  creadoEn: string;
}

/** Las brasas de una misma publicación se agrupan en un solo aviso. */
export async function actividad(db: Consultas, quien: string): Promise<Aviso[]> {
  const filas = await db.q<Omit<Aviso, "creadoEn"> & { creadoEn: Date | string }>(
    `with mios as (
       select a.*, case when a.tipo = 'brasa' then a.publicacion_id::text else a.id::text end grupo from aviso a
        where a.destinatario_id = $1 and (a.actor_id is null or not hay_bloqueo($1::uuid, a.actor_id)))
     select (array_agg(m.id order by m.creado_en desc))[1] id, m.tipo, (array_agg(pf.nickname order by m.creado_en desc))[1] actor, count(*)::int - 1 otras,
       m.publicacion_id "publicacionId", coalesce(p.titulo, '') titulo, (array_agg(m.detalle order by m.creado_en desc))[1] detalle,
       bool_or(m.leido_en is null) nuevo, max(m.creado_en) "creadoEn"
     from mios m left join perfil pf on pf.id = m.actor_id left join publicacion p on p.id = m.publicacion_id
     where p.id is null or p.estado <> 'eliminada'
     group by m.grupo, m.tipo, m.publicacion_id, p.titulo order by max(m.creado_en) desc limit 50`,
    [quien],
  );
  return filas.map((f) => ({ ...f, creadoEn: new Date(f.creadoEn).toISOString() }));
}
export async function sinLeer(db: Consultas, quien: string): Promise<number> {
  const [x] = await db.q<{ n: number }>("select count(*)::int n from aviso a where a.destinatario_id = $1 and a.leido_en is null and (a.actor_id is null or not hay_bloqueo($1::uuid, a.actor_id))", [quien]);
  return x?.n ?? 0;
}
export async function marcarLeidos(db: Consultas, quien: string): Promise<void> {
  await db.q("update aviso set leido_en = now() where destinatario_id = $1 and leido_en is null", [quien]);
}
