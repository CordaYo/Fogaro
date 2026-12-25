import type { Consultas, Db } from "../lib/db.server.ts";
import { ErrorDeUso, noExiste } from "../lib/errores.ts";
import type { FotoLista } from "../lib/fotos.server.ts";
import { esId, normalizar } from "../lib/texto.ts";
import { leerIntereses } from "./intereses.server.ts";
import { mezclar, type Origen, type Puesto } from "./mezcla.ts";

export const POR_PAGINA = 10;
const MAX_CANDIDATAS = 300;

export interface Tarjeta {
  id: string;
  tipo: "foto" | "receta";
  titulo: string;
  texto: string;
  autor: string;
  autorId: string;
  publicadaEn: string;
  estado: "publicada" | "oculta";
  fotos: { id: string; ancho: number; alto: number }[];
  peso: number | null;
  fuego: string | null;
  minutos: number | null;
  reposo: number | null;
  brasas: number;
  comentarios: number;
  pruebas: number;
  comentario: { autor: string; texto: string } | null;
  miBrasa: boolean;
  guardada: boolean;
  mia: boolean;
  porque?: string;
}

/** Arma las tarjetas pedidas, en el mismo orden. Vuelve a aplicar la regla de lectura. */
export async function tarjetas(db: Consultas, quien: string | null, ids: string[]): Promise<Tarjeta[]> {
  if (!ids.length) return [];
  const filas = await db.q<Omit<Tarjeta, "publicadaEn"> & { publicadaEn: Date | string }>(
    `with pedidas as (select e.id::uuid id, e.n from jsonb_array_elements_text(($2::text)::jsonb) with ordinality e(id, n))
     select p.id, p.tipo, p.titulo, p.texto, p.estado, a.nickname autor, a.id "autorId", p.publicada_en "publicadaEn",
       coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'ancho', f.ancho, 'alto', f.alto) order by f.orden) from foto f where f.publicacion_id = p.id), '[]'::jsonb) fotos,
       r.peso_g peso, ef.nombre fuego, r.minutos, r.reposo_min reposo,
       (select count(*)::int from brasa b where b.publicacion_id = p.id) brasas,
       (select count(*)::int from comentarios_visibles($1::uuid) c where c.publicacion_id = p.id) comentarios,
       (select count(*)::int from prueba x where x.publicacion_id = p.id) pruebas,
       (select jsonb_build_object('autor', cp.nickname, 'texto', c.texto) from comentarios_visibles($1::uuid) c join perfil cp on cp.id = c.autor_id
         where c.publicacion_id = p.id and c.respuesta_a is null order by c.creado_en desc limit 1) comentario,
       exists (select 1 from brasa b where b.publicacion_id = p.id and b.perfil_id = $1::uuid) "miBrasa",
       exists (select 1 from guardado g where g.publicacion_id = p.id and g.perfil_id = $1::uuid) guardada,
       coalesce(p.autor_id = $1::uuid, false) mia
     from pedidas join publicacion p on p.id = pedidas.id join perfil a on a.id = p.autor_id
       left join receta r on r.publicacion_id = p.id left join etiqueta ef on ef.id = r.fuego
     where puede_ver(p.id, $1::uuid) order by pedidas.n`,
    [quien, JSON.stringify(ids)],
  );
  return filas.map((f) => ({ ...f, publicadaEn: new Date(f.publicadaEn).toISOString() }));
}

export interface Pagina {
  lista: Tarjeta[];
  siguiente: string | null;
}

/** Lista por fecha con cursor, para no repetir ni saltar publicaciones. */
async function porFecha(db: Consultas, quien: string | null, cursor: string | null, filtro = "true", params: unknown[] = []): Promise<Pagina> {
  const [fecha, id] = (cursor ?? "").split("|");
  const conCursor = !!fecha && esId(id) && !Number.isNaN(Date.parse(fecha));
  const n = params.length;
  const filas = await db.q<{ id: string; f: string }>(
    `select v.id, v.publicada_en::text f from publicaciones_visibles($1::uuid) v
      where ${filtro} ${conCursor ? `and (v.publicada_en, v.id) < ($${n + 2}::timestamptz, $${n + 3}::uuid)` : ""}
      order by v.publicada_en desc, v.id desc limit ${POR_PAGINA + 1}`,
    [quien, ...params, ...(conCursor ? [fecha, id] : [])],
  );
  const pagina = filas.slice(0, POR_PAGINA);
  const ultima = pagina.at(-1);
  return { lista: await tarjetas(db, quien, pagina.map((f) => f.id)), siguiente: filas.length > POR_PAGINA && ultima ? `${ultima.f}|${ultima.id}` : null };
}

export const loUltimo = (db: Consultas, quien: string | null, cursor: string | null) => porFecha(db, quien, cursor);
export const dePerfil = (db: Consultas, quien: string, perfilId: string, cursor: string | null) => porFecha(db, quien, cursor, "v.autor_id = $2::uuid", [perfilId]);
export const guardadas = (db: Consultas, quien: string, cursor: string | null) =>
  porFecha(db, quien, cursor, "exists (select 1 from guardado g where g.publicacion_id = v.id and g.perfil_id = $1::uuid)");

export function buscar(db: Consultas, quien: string | null, consulta: string, etiqueta: string | null, cursor: string | null): Promise<Pagina> {
  const palabras = normalizar(consulta).split(/\s+/).filter(Boolean).slice(0, 6);
  const filtros = palabras.map((_, i) => `v.busqueda like $${i + 2}`);
  const params: unknown[] = palabras.map((p) => `%${p.replace(/[\\%_]/g, "\\$&")}%`);
  if (etiqueta) {
    params.push(etiqueta);
    filtros.push(`exists (select 1 from publicacion_etiqueta e where e.publicacion_id = v.id and e.etiqueta_id = $${params.length + 1})`);
  }
  return porFecha(db, quien, cursor, filtros.join(" and ") || "true", params);
}

const MOTIVO: Record<Origen, string> = { afin: "", descubrir: "Algo distinto, para probar", nuevo: "Nuevo en la comunidad" };

const SIN_RECHAZOS = `not exists (select 1 from senal s where s.publicacion_id = v.id and s.perfil_id = $1::uuid and s.accion = 'no_interesa')
  and not exists (select 1 from reporte r where r.publicacion_id = v.id and r.comentario_id is null and r.motivo = 'peligro' and r.estado = 'abierto')`;
const VISITA_MIN = 15;

/**
 * «Para ti»: ordena por intereses y guarda ese orden durante la visita, para que avanzar
 * o volver atrás no lo cambie. `nueva` pide un orden recién calculado.
 */
export async function paraTi(db: Db, quien: string, cursor: string | null, nueva = false): Promise<Pagina> {
  const [visita, desdeTexto] = (cursor ?? "").split("|");
  let v: { id: string; orden: Puesto[] } | undefined;
  if (esId(visita)) [v] = await db.q("select id, orden from visita_inicio where id = $1 and perfil_id = $2", [visita, quien]);
  const desde = v ? Math.max(0, Number.parseInt(desdeTexto ?? "0", 10) || 0) : 0;
  if (!v && !nueva) [v] = await db.q("select id, orden from visita_inicio where perfil_id = $1 and creada_en > now() - make_interval(mins => $2::int) order by creada_en desc limit 1", [quien, VISITA_MIN]);
  if (!v) {
    const candidatas = await db.q<{ id: string; autorId: string; etiquetas: string[]; publicada: number }>(
      `select v.id, v.autor_id "autorId", (extract(epoch from v.publicada_en) * 1000)::float8 publicada,
         coalesce((select jsonb_agg(e.etiqueta_id order by e.etiqueta_id) from publicacion_etiqueta e where e.publicacion_id = v.id), '[]'::jsonb) etiquetas
       from publicaciones_visibles($1::uuid) v where v.autor_id <> $1::uuid and ${SIN_RECHAZOS}
       order by v.publicada_en desc limit ${MAX_CANDIDATAS}`,
      [quien],
    );
    const orden = mezclar(candidatas, await leerIntereses(db, quien));
    await db.q("delete from visita_inicio where perfil_id = $1 and creada_en < now() - interval '1 day'", [quien]);
    const [n] = await db.q<{ id: string }>("insert into visita_inicio (perfil_id, orden) values ($1, ($2::text)::jsonb) returning id", [quien, JSON.stringify(orden)]);
    v = { id: n!.id, orden };
  }
  const { id, orden } = v;
  const tramo = orden.slice(desde, desde + POR_PAGINA);
  const nombres = new Map((await db.q<{ id: string; nombre: string }>("select id, nombre from etiqueta")).map((e) => [e.id, e.nombre]));
  // El orden puede ser de hace unos minutos: se vuelve a quitar lo que la persona rechazó o se reportó como peligroso.
  const vigentes = new Set((await db.q<{ id: string }>(`select v.id from publicaciones_visibles($1::uuid) v where v.id in (select x::uuid from jsonb_array_elements_text(($2::text)::jsonb) x) and ${SIN_RECHAZOS}`, [quien, JSON.stringify(tramo.map((p) => p.id))])).map((f) => f.id));
  const puestos = new Map(tramo.map((p) => [p.id, p]));
  const lista = (await tarjetas(db, quien, tramo.map((p) => p.id).filter((x) => vigentes.has(x)))).map((t) => {
    const p = puestos.get(t.id)!;
    return { ...t, porque: p.porque ? `Porque te interesa: ${nombres.get(p.porque)?.toLowerCase()}` : MOTIVO[p.origen] };
  });
  return { lista, siguiente: desde + POR_PAGINA < orden.length ? `${id}|${desde + POR_PAGINA}` : null };
}

export interface Comentario {
  id: string;
  autor: string;
  autorId: string;
  texto: string;
  creadoEn: string;
  respuestaA: string | null;
  mio: boolean;
}
export interface Detalle extends Tarjeta {
  pasos: string;
  ingredientes: string;
  visibilidad: "comunidad" | "publica";
  version: number;
  etiquetas: string[];
  pesoG: number | null;
  fuegoId: string | null;
  miPrueba: { resultado: string; nota: string } | null;
  resultados: { resulto: number; ajustes: number; no_resulto: number };
  hilo: Comentario[];
}

export async function detalle(db: Consultas, quien: string | null, id: string): Promise<Detalle> {
  if (!esId(id)) throw noExiste();
  const [t] = await tarjetas(db, quien, [id]);
  if (!t) throw noExiste();
  const [extra] = await db.q<Pick<Detalle, "pasos" | "ingredientes" | "visibilidad" | "version" | "etiquetas" | "fuegoId" | "miPrueba" | "resultados">>(
    `select coalesce(r.pasos, '') pasos, coalesce(r.ingredientes, '') ingredientes, p.visibilidad, p.version, r.fuego "fuegoId",
       coalesce((select jsonb_agg(etiqueta_id) from publicacion_etiqueta where publicacion_id = p.id), '[]'::jsonb) etiquetas,
       (select jsonb_build_object('resultado', x.resultado, 'nota', x.nota) from prueba x where x.publicacion_id = p.id and x.perfil_id = $2::uuid) "miPrueba",
       (select jsonb_build_object('resulto', count(*) filter (where resultado = 'resulto'), 'ajustes', count(*) filter (where resultado = 'ajustes'),
         'no_resulto', count(*) filter (where resultado = 'no_resulto')) from prueba where publicacion_id = p.id) resultados
     from publicacion p left join receta r on r.publicacion_id = p.id where p.id = $1`,
    [id, quien],
  );
  const hilo = await db.q<Omit<Comentario, "creadoEn"> & { creadoEn: Date | string }>(
    `select c.id, a.nickname autor, c.autor_id "autorId", c.texto, c.creado_en "creadoEn", c.respuesta_a "respuestaA", coalesce(c.autor_id = $2::uuid, false) mio
       from comentarios_visibles($2::uuid) c join perfil a on a.id = c.autor_id
       left join comentario padre on padre.id = c.respuesta_a
      where c.publicacion_id = $1 order by coalesce(padre.creado_en, c.creado_en), coalesce(c.respuesta_a, c.id), c.respuesta_a is not null, c.creado_en limit 300`,
    [id, quien],
  );
  // Si el comentario original ya no se ve, sus respuestas tampoco, porque quedarían sin contexto.
  const visibles = new Set(hilo.map((c) => c.id));
  return { ...t, ...extra!, pesoG: t.peso, hilo: hilo.filter((c) => !c.respuestaA || visibles.has(c.respuestaA)).map((c) => ({ ...c, creadoEn: new Date(c.creadoEn).toISOString() })) };
}

/** «Para seguir»: hasta tres publicaciones que comparten temas, de distinto tipo cuando se puede. */
export async function relacionadas(db: Consultas, quien: string | null, id: string): Promise<Tarjeta[]> {
  const filas = await db.q<{ id: string }>(
    `select v.id from publicaciones_visibles($1::uuid) v join publicacion_etiqueta e on e.publicacion_id = v.id
      where v.id <> $2::uuid and e.etiqueta_id in (select etiqueta_id from publicacion_etiqueta where publicacion_id = $2::uuid)
      group by v.id, v.tipo, v.publicada_en order by (v.tipo = 'receta') desc, count(*) desc, v.publicada_en desc limit 3`,
    [quien, id],
  );
  return tarjetas(db, quien, filas.map((f) => f.id));
}

export interface Borrador {
  tipo: "foto" | "receta";
  titulo: string;
  texto: string;
  visibilidad: "comunidad" | "publica";
  etiquetas: string[];
  pasos: string;
  ingredientes: string;
  pesoG: number | null;
  fuego: string | null;
  minutos: number | null;
  reposo: number | null;
}

async function etiquetasDe(db: Consultas, b: Borrador): Promise<{ ids: string[]; nombres: string[] }> {
  const todas = await db.q<{ id: string; nombre: string; tipo: string }>("select id, nombre, tipo from etiqueta");
  if (b.fuego && !todas.some((e) => e.id === b.fuego && e.tipo === "fuego")) throw new ErrorDeUso("Elige un tipo de fuego de la lista.", { campo: "fuego" });
  const quiere = new Set([...b.etiquetas, b.tipo === "receta" ? "recetas" : "asados", ...(b.fuego ? [b.fuego] : [])]);
  const mias = todas.filter((e) => quiere.has(e.id));
  return { ids: mias.map((e) => e.id), nombres: mias.map((e) => e.nombre) };
}

/** `fotos` se omite al editar, porque las fotos no cambian. */
export function revisar(b: Borrador, fotos?: number): void {
  if (b.tipo === "foto" && fotos === 0) throw new ErrorDeUso("Agrega al menos una foto.", { campo: "fotos" });
  if (fotos !== undefined && fotos > 4) throw new ErrorDeUso("Puedes subir hasta 4 fotos.", { campo: "fotos" });
  if (b.tipo === "receta") {
    if (b.titulo.trim().length < 3) throw new ErrorDeUso("Ponle un nombre a la receta.", { campo: "titulo" });
    if (!b.pasos.trim()) throw new ErrorDeUso("Cuenta cómo se hace, aunque sea en pocas líneas.", { campo: "pasos" });
  }
  const largos: [string, string, number][] = [["titulo", b.titulo, 90], ["texto", b.texto, 1500], ["pasos", b.pasos, 4000], ["ingredientes", b.ingredientes, 2000]];
  for (const [campo, v, max] of largos) if (v.trim().length > max) throw new ErrorDeUso(`Usa hasta ${max.toLocaleString("es-CL")} caracteres.`, { campo });
  const rangos: [string, number | null, number][] = [["peso", b.pesoG, 200_000], ["minutos", b.minutos, 4320], ["reposo", b.reposo, 1440]];
  for (const [campo, v, max] of rangos) if (v !== null && (!Number.isInteger(v) || v < 1 || v > max)) throw new ErrorDeUso("Revisa este dato, parece fuera de rango.", { campo });
}

async function escribirDetalles(t: Consultas, id: string, b: Borrador): Promise<void> {
  const e = await etiquetasDe(t, b);
  const esReceta = b.tipo === "receta";
  await t.q("update publicacion set busqueda = $2 where id = $1", [id, normalizar([b.titulo, b.texto, ...(esReceta ? [b.ingredientes, b.pasos] : []), ...e.nombres].join(" "))]);
  await t.q("delete from publicacion_etiqueta where publicacion_id = $1", [id]);
  await t.q("insert into publicacion_etiqueta (publicacion_id, etiqueta_id) select $1::uuid, x from jsonb_array_elements_text(($2::text)::jsonb) x", [id, JSON.stringify(e.ids)]);
  if (!esReceta) return;
  await t.q(
    `insert into receta (publicacion_id, pasos, ingredientes, peso_g, fuego, minutos, reposo_min) values ($1, $2, $3, $4, $5, $6, $7)
     on conflict (publicacion_id) do update set pasos = excluded.pasos, ingredientes = excluded.ingredientes, peso_g = excluded.peso_g,
       fuego = excluded.fuego, minutos = excluded.minutos, reposo_min = excluded.reposo_min`,
    [id, b.pasos.trim(), b.ingredientes.trim(), b.pesoG, b.fuego, b.minutos, b.reposo],
  );
}

export async function yaEnviada(db: Consultas, autorId: string, clave: string): Promise<string | null> {
  const [x] = await db.q<{ id: string }>("select id from publicacion where autor_id = $1 and clave_envio = $2", [autorId, clave]);
  return x?.id ?? null;
}

/** Publica. Repetir la misma clave devuelve la publicación original en vez de duplicarla. */
export async function publicar(db: Db, autorId: string, b: Borrador, fotos: FotoLista[], clave: string): Promise<{ id: string; nueva: boolean }> {
  revisar(b, fotos.length);
  return db.tx(async (t) => {
    const [p] = await t.q<{ id: string }>(
      `insert into publicacion (autor_id, tipo, titulo, texto, visibilidad, clave_envio) values ($1, $2, $3, $4, $5, $6)
       on conflict (autor_id, clave_envio) do nothing returning id`,
      [autorId, b.tipo, b.tipo === "receta" ? b.titulo.trim() : "", b.texto.trim(), b.visibilidad, clave],
    );
    if (!p) return { id: (await yaEnviada(t, autorId, clave))!, nueva: false };
    for (const [i, f] of fotos.entries()) await t.q("insert into foto (id, publicacion_id, orden, ancho, alto) values ($1, $2, $3, $4, $5)", [f.id, p.id, i, f.ancho, f.alto]);
    await escribirDetalles(t, p.id, b);
    return { id: p.id, nueva: true };
  });
}

/** Solo el autor edita. El tipo no cambia, y exige la versión que la persona tenía a la vista. */
export async function editar(db: Db, autorId: string, id: string, version: number, b: Borrador): Promise<void> {
  revisar(b);
  if (!esId(id)) throw noExiste();
  await db.tx(async (t) => {
    const [p] = await t.q<{ tipo: string; version: number }>("select tipo, version from publicacion where id = $1 and autor_id = $2 and estado <> 'eliminada' for update", [id, autorId]);
    if (!p || p.tipo !== b.tipo) throw noExiste();
    if (p.version !== version) throw new ErrorDeUso("Esta publicación cambió en otra ventana. Vuelve a abrirla antes de editar.", { estado: 409 });
    await t.q("update publicacion set titulo = $2, texto = $3, visibilidad = $4, version = version + 1 where id = $1", [id, b.tipo === "receta" ? b.titulo.trim() : "", b.texto.trim(), b.visibilidad]);
    await escribirDetalles(t, id, b);
  });
}

export async function eliminar(db: Consultas, autorId: string, id: string): Promise<void> {
  const ok = esId(id) && (await db.q("update publicacion set estado = 'eliminada' where id = $1 and autor_id = $2 and estado <> 'eliminada' returning id", [id, autorId])).length;
  if (!ok) throw noExiste();
}

export async function puedeVerFoto(db: Consultas, quien: string | null, fotoId: string): Promise<boolean> {
  if (!esId(fotoId)) return false;
  return (await db.q("select 1 from foto f where f.id = $1 and puede_ver(f.publicacion_id, $2::uuid)", [fotoId, quien])).length > 0;
}

export async function perfilPublico(db: Consultas, quien: string, nickname: string) {
  const [p] = await db.q<{ id: string; nickname: string; bio: string }>("select id, nickname, bio from perfil where nickname_norm = $1 and not hay_bloqueo(id, $2::uuid)", [normalizar(nickname), quien]);
  if (!p) throw new ErrorDeUso("No encontramos a esa persona.", { estado: 404 });
  return p;
}
