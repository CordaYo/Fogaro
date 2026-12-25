import { MOTIVOS } from "../lib/catalogos.ts";
import type { Consultas, Db } from "../lib/db.server.ts";
import { ErrorDeUso, noExiste } from "../lib/errores.ts";
import { esId } from "../lib/texto.ts";

export async function reportar(db: Db, quien: string, publicacionId: string, comentarioId: string | null, motivo: string): Promise<void> {
  if (!Object.hasOwn(MOTIVOS, motivo)) throw new ErrorDeUso("Elige un motivo.", { campo: "motivo" });
  if (!esId(publicacionId) || (comentarioId && !esId(comentarioId))) throw noExiste();
  await db.tx(async (t) => {
    const [p] = await t.q<{ autor_id: string }>("select autor_id from publicaciones_visibles($1::uuid) where id = $2::uuid", [quien, publicacionId]);
    if (!p) throw noExiste();
    let autor = p.autor_id;
    if (comentarioId) {
      const [c] = await t.q<{ autor_id: string }>("select autor_id from comentarios_visibles($1::uuid) where id = $2::uuid and publicacion_id = $3::uuid", [quien, comentarioId, publicacionId]);
      if (!c) throw noExiste();
      autor = c.autor_id;
    }
    if (autor === quien) throw new ErrorDeUso("Esto lo escribiste tú. Puedes eliminarlo directamente.");
    await t.q(
      `insert into reporte (reportante_id, publicacion_id, comentario_id, motivo) values ($1, $2, $3, $4)
       on conflict (reportante_id, publicacion_id, coalesce(comentario_id, publicacion_id)) where estado = 'abierto' do update set motivo = excluded.motivo`,
      [quien, publicacionId, comentarioId, motivo],
    );
  });
}

export async function bloquear(db: Consultas, quien: string, a: string): Promise<void> {
  if (!esId(a) || a === quien) throw new ErrorDeUso("No puedes bloquear esta cuenta.");
  await db.q("insert into bloqueo (perfil_id, bloqueado_id) select $1, id from perfil where id = $2 on conflict do nothing", [quien, a]);
}
export async function desbloquear(db: Consultas, quien: string, a: string): Promise<void> {
  if (esId(a)) await db.q("delete from bloqueo where perfil_id = $1 and bloqueado_id = $2", [quien, a]);
}
export const bloqueadas = (db: Consultas, quien: string) =>
  db.q<{ id: string; nickname: string }>("select p.id, p.nickname from bloqueo b join perfil p on p.id = b.bloqueado_id where b.perfil_id = $1 order by b.creado_en desc", [quien]);

export interface Caso {
  publicacionId: string;
  comentarioId: string | null;
  autorId: string;
  autor: string;
  titulo: string;
  texto: string;
  foto: string | null;
  motivos: string[];
  reportes: number;
  oculto: boolean;
}

const CASOS = `
  select p.id "publicacionId", c.id "comentarioId", a.id "autorId", a.nickname autor, p.titulo, case when c.id is null then concat_ws(E'\\n', nullif(p.texto, ''), r.pasos) else c.texto end texto,
    (select f.id from foto f where f.publicacion_id = p.id and c.id is null order by f.orden limit 1) foto,
    (case when c.id is null then p.estado = 'oculta' else c.estado = 'oculto' end) oculto`;

/** Reportes abiertos, agrupados por contenido. Los de riesgo van primero. */
export const casosAbiertos = (db: Consultas) =>
  db.q<Caso>(
    `${CASOS}, jsonb_agg(distinct x.motivo) motivos, count(*)::int reportes
     from reporte x join publicacion p on p.id = x.publicacion_id left join comentario c on c.id = x.comentario_id
       join perfil a on a.id = coalesce(c.autor_id, p.autor_id) left join receta r on r.publicacion_id = p.id
     where x.estado = 'abierto' group by p.id, c.id, a.id, r.pasos order by bool_or(x.motivo = 'peligro') desc, min(x.creado_en) limit 100`,
  );

/** Lo que está oculto y se puede restituir. */
export const casosOcultos = (db: Consultas) =>
  db.q<Caso>(
    `${CASOS}, '[]'::jsonb motivos, 0 reportes
     from (select distinct publicacion_id, comentario_id from decision_moderacion where accion = 'ocultar') d
       join publicacion p on p.id = d.publicacion_id left join comentario c on c.id = d.comentario_id
       join perfil a on a.id = coalesce(c.autor_id, p.autor_id) left join receta r on r.publicacion_id = p.id
     where case when c.id is null then p.estado = 'oculta' else c.estado = 'oculto' end order by p.publicada_en desc limit 100`,
  );

export type AccionModeracion = "ocultar" | "desestimar" | "restituir";

export async function decidir(db: Db, moderador: { id: string; moderador: boolean }, publicacionId: string, comentarioId: string | null, accion: string, motivo: string): Promise<void> {
  if (!moderador.moderador) throw new ErrorDeUso("No tienes permiso para moderar.", { estado: 403 });
  if (!["ocultar", "desestimar", "restituir"].includes(accion)) throw new ErrorDeUso("Elige una acción.");
  if (motivo.trim().length < 5 || motivo.trim().length > 500) throw new ErrorDeUso("Escribe el motivo, con al menos 5 caracteres.", { campo: "motivo" });
  if (!esId(publicacionId) || (comentarioId && !esId(comentarioId))) throw noExiste();
  await db.tx(async (t) => {
    const [x] = await t.q<{ autor_id: string }>(
      comentarioId ? "select autor_id from comentario where id = $1 and publicacion_id = $2 for update" : "select autor_id from publicacion where id = $1 for update",
      comentarioId ? [comentarioId, publicacionId] : [publicacionId],
    );
    if (!x) throw noExiste();
    if (x.autor_id === moderador.id) throw new ErrorDeUso("Este contenido es tuyo. Tiene que resolverlo otra persona.", { estado: 403 });
    if (accion !== "desestimar") {
      const ocultar = accion === "ocultar";
      // Lo que su autor eliminó no vuelve a aparecer.
      if (comentarioId) await t.q("update comentario set estado = $2 where id = $1 and estado = $3", [comentarioId, ocultar ? "oculto" : "visible", ocultar ? "visible" : "oculto"]);
      else await t.q("update publicacion set estado = $2 where id = $1 and estado = $3", [publicacionId, ocultar ? "oculta" : "publicada", ocultar ? "publicada" : "oculta"]);
      await t.q("insert into aviso (destinatario_id, tipo, publicacion_id, detalle) values ($1, 'moderacion', $2, $3)", [x.autor_id, publicacionId, `${ocultar ? "Ocultamos" : "Restituimos"} ${comentarioId ? "un comentario tuyo" : "tu publicación"}. ${motivo.trim()}`.slice(0, 300)]);
    }
    await t.q("insert into decision_moderacion (moderador_id, publicacion_id, comentario_id, accion, motivo) values ($1, $2, $3, $4, $5)", [moderador.id, publicacionId, comentarioId, accion, motivo.trim()]);
    await t.q("update reporte set estado = 'resuelto' where publicacion_id = $1 and comentario_id is not distinct from $2::uuid and estado = 'abierto'", [publicacionId, comentarioId]);
  });
}
