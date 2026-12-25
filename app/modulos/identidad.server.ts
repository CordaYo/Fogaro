import { createHash, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import type { Consultas, Db } from "../lib/db.server.ts";
import { ErrorDeUso } from "../lib/errores.ts";
import { normalizar } from "../lib/texto.ts";

export interface Miembro {
  id: string;
  nickname: string | null;
  bio: string;
  moderador: boolean;
}

const VIGENCIA_CODIGO_MIN = 10;
const VIGENCIA_SESION_DIAS = 30;
const MAX_INTENTOS = 5;
const MAX_CODIGOS_POR_HORA = 5;
const RESERVADOS = new Set(["fogaro", "fogaroclub", "fogaro_club", "admin", "administrador", "moderacion", "moderador", "soporte", "ayuda", "equipo"]);

function secreto(): string {
  const s = process.env.FOGARO_SECRETO;
  if (s && s.length >= 32) return s;
  if (process.env.NODE_ENV === "production") throw new Error("Falta FOGARO_SECRETO, de 32 caracteres o más.");
  return "solo-para-desarrollo-local-no-usar";
}
const huella = (t: string) => createHash("sha256").update(`${secreto()}:${t}`).digest("hex");

export function normalizarCorreo(v: string): string {
  const c = v.trim().toLowerCase();
  if (c.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c)) throw new ErrorDeUso("Revisa el correo, parece incompleto.", { campo: "correo" });
  return c;
}

/** Devuelve el código para que quien llama lo envíe. Nunca indica si el correo ya tiene cuenta. */
export async function crearCodigo(db: Consultas, correo: string): Promise<string> {
  const [{ n }] = (await db.q<{ n: number }>("select count(*)::int n from codigo_acceso where correo_norm = $1 and creado_en > now() - interval '1 hour'", [correo])) as [{ n: number }];
  if (n >= MAX_CODIGOS_POR_HORA) throw new ErrorDeUso("Pediste varios códigos seguidos. Espera un rato y prueba de nuevo.", { estado: 429 });
  const codigo = String(randomInt(0, 1_000_000)).padStart(6, "0");
  await db.q("update codigo_acceso set usado_en = now() where correo_norm = $1 and usado_en is null", [correo]);
  await db.q("insert into codigo_acceso (correo_norm, codigo_hash, vence_en) values ($1, $2, now() + make_interval(mins => $3::int))", [correo, huella(`${correo}:${codigo}`), VIGENCIA_CODIGO_MIN]);
  return codigo;
}

export async function entrarConCodigo(db: Db, correo: string, codigo: string): Promise<string> {
  const invalido = () => new ErrorDeUso("El código no es correcto o ya venció. Puedes pedir otro.", { campo: "codigo" });
  // El intento se cuenta antes de comparar y en una sola instrucción, para que no se puedan probar muchos códigos a la vez.
  const [c] = await db.q<{ id: string; codigo_hash: string }>(
    `update codigo_acceso set intentos = intentos + 1
      where id = (select id from codigo_acceso where correo_norm = $1 order by creado_en desc limit 1)
        and usado_en is null and vence_en > now() and intentos < $2
      returning id, codigo_hash`,
    [correo, MAX_INTENTOS],
  );
  if (!c || !timingSafeEqual(Buffer.from(c.codigo_hash), Buffer.from(huella(`${correo}:${codigo}`)))) throw invalido();
  return db.tx(async (t) => {
    const usado = await t.q("update codigo_acceso set usado_en = now() where id = $1 and usado_en is null returning id", [c.id]);
    if (!usado.length) throw invalido();
    await t.q("insert into cuenta (correo_norm) values ($1) on conflict (correo_norm) do nothing", [correo]);
    const [cuenta] = await t.q<{ id: string; estado: string }>("select id, estado from cuenta where correo_norm = $1", [correo]);
    if (!cuenta || cuenta.estado !== "activa") throw new ErrorDeUso("Esta cuenta está suspendida. Escríbenos si crees que es un error.", { estado: 403 });
    return crearSesion(t, cuenta.id);
  });
}

export async function crearSesion(db: Consultas, cuentaId: string): Promise<string> {
  const token = randomBytes(32).toString("base64url");
  await db.q("insert into sesion (token_hash, cuenta_id, vence_en) values ($1, $2, now() + make_interval(days => $3::int))", [huella(token), cuentaId, VIGENCIA_SESION_DIAS]);
  return token;
}

export async function leerSesion(db: Consultas, token: string): Promise<Miembro | null> {
  const [m] = await db.q<Miembro>(
    `select c.id, p.nickname, coalesce(p.bio, '') bio, exists (select 1 from rol r where r.cuenta_id = c.id) moderador
       from sesion s join cuenta c on c.id = s.cuenta_id left join perfil p on p.id = c.id
      where s.token_hash = $1 and s.vence_en > now() and c.estado = 'activa'`,
    [huella(token)],
  );
  return m ?? null;
}

export async function cerrarSesion(db: Consultas, token: string): Promise<void> {
  await db.q("delete from sesion where token_hash = $1", [huella(token)]);
}
export async function cerrarTodas(db: Consultas, cuentaId: string): Promise<void> {
  await db.q("delete from sesion where cuenta_id = $1", [cuentaId]);
}

function validarNickname(nickname: string): string {
  const norm = normalizar(nickname);
  if (norm.length < 3 || norm.length > 24) throw new ErrorDeUso("Usa entre 3 y 24 caracteres.", { campo: "nickname" });
  if (!/^[a-z0-9_]+$/.test(norm)) throw new ErrorDeUso("Usa solo letras, números y guion bajo.", { campo: "nickname" });
  if (RESERVADOS.has(norm)) throw new ErrorDeUso("Ese nombre está reservado. Prueba con otro.", { campo: "nickname" });
  return norm;
}

async function sugerir(db: Consultas, norm: string): Promise<string> {
  const base = norm.slice(0, 18);
  const opciones = [`${base}_asa`, `${base}_brasa`, `${base}_${randomInt(10, 99)}`];
  const usados = new Set((await db.q<{ nickname_norm: string }>("select nickname_norm from perfil where nickname_norm in ($1, $2, $3)", opciones)).map((x) => x.nickname_norm));
  return opciones.find((o) => !usados.has(o)) ?? "";
}

export async function crearPerfil(db: Db, cuentaId: string, d: { nickname: string; bio: string; mayor: boolean; normas: boolean }): Promise<void> {
  if (!d.mayor) throw new ErrorDeUso("Fogaro es para mayores de 18 años.", { campo: "mayor" });
  if (!d.normas) throw new ErrorDeUso("Para entrar tienes que aceptar las normas.", { campo: "normas" });
  const norm = validarNickname(d.nickname);
  if (d.bio.trim().length > 160) throw new ErrorDeUso("Usa hasta 160 caracteres.", { campo: "bio" });
  await db.tx(async (t) => {
    const ok = await t.q("insert into perfil (id, nickname, nickname_norm, bio) values ($1, $2, $3, $4) on conflict do nothing returning id", [cuentaId, d.nickname.trim(), norm, d.bio.trim()]);
    if (!ok.length) {
      const [mio] = await t.q("select 1 from perfil where id = $1", [cuentaId]);
      if (mio) return;
      const s = await sugerir(t, norm);
      throw new ErrorDeUso(`Ese nickname ya está ocupado.${s ? ` ¿Qué tal ${s}?` : ""}`, { campo: "nickname", estado: 409 });
    }
    await t.q("update cuenta set mayor_de_18_en = now(), normas_en = now() where id = $1", [cuentaId]);
  });
}
