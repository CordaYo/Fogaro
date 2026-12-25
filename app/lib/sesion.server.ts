import { createContext, createCookie, data, redirect, type RouterContextProvider } from "react-router";
import { leerSesion, type Miembro } from "../modulos/identidad.server.ts";
import { obtenerDb } from "./db.server.ts";
import { ErrorDeUso } from "./errores.ts";

const cookie = createCookie("fogaro_sesion", { httpOnly: true, sameSite: "lax", path: "/", secure: !import.meta.env.DEV, maxAge: 30 * 24 * 60 * 60 });

export interface Visita {
  miembro: Miembro | null;
  token: string | null;
}
export type MiembroConPerfil = Miembro & { nickname: string };
const contexto = createContext<Visita>({ miembro: null, token: null });
type Ctx = Readonly<RouterContextProvider>;

/** Rechaza envíos que vienen desde otro sitio, además de la protección de la cookie. */
export function mismoOrigen(request: Request): boolean {
  if (request.method === "GET" || request.method === "HEAD") return true;
  const origen = request.headers.get("Origin");
  if (!origen) return false;
  return URL.canParse(origen) && new URL(origen).host === new URL(request.url).host;
}

export async function prepararVisita({ request, context }: { request: Request; context: Ctx }, next: () => Promise<Response>): Promise<Response> {
  if (!mismoOrigen(request)) throw new Response("Envío no permitido.", { status: 403 });
  const token: unknown = await cookie.parse(request.headers.get("Cookie"));
  if (typeof token === "string" && token) context.set(contexto, { token, miembro: await leerSesion(await obtenerDb(), token) });
  const r = await next();
  r.headers.set("X-Content-Type-Options", "nosniff");
  r.headers.set("X-Frame-Options", "DENY");
  r.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  if (!r.headers.has("Cache-Control")) r.headers.set("Cache-Control", "private, no-store");
  return r;
}

export const visita = (context: Ctx): Visita => context.get(contexto);

export function requiereCuenta(context: Ctx, request: Request): Miembro {
  const { miembro } = visita(context);
  if (miembro) return miembro;
  const url = new URL(request.url);
  const volver = request.method === "GET" ? url.pathname.replace(/\.data$/, "") + url.search : "/inicio";
  throw redirect(`/entrar?volver=${encodeURIComponent(volver)}`);
}
export function requiereMiembro(context: Ctx, request: Request): MiembroConPerfil {
  const m = requiereCuenta(context, request);
  if (!m.nickname) throw redirect("/crear-perfil");
  return m as MiembroConPerfil;
}
export function requiereModerador(context: Ctx, request: Request): MiembroConPerfil {
  const m = requiereMiembro(context, request);
  if (!m.moderador) throw data("Esta página no existe.", { status: 404 });
  return m;
}

export const ponerCookie = (token: string) => cookie.serialize(token);
export const quitarCookie = () => cookie.serialize("", { maxAge: 0 });

export interface Fallo {
  ok: false;
  error: string;
  campo?: string;
}
/** Para acciones: un error esperado vuelve al formulario con su mensaje. */
export async function intentar<T>(fn: () => Promise<T>) {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof ErrorDeUso) return data<Fallo>({ ok: false, error: e.message, campo: e.campo }, { status: e.estado });
    throw e;
  }
}
/** Para lecturas: un error esperado muestra la página de error con su mensaje. */
export async function cargar<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof ErrorDeUso) throw data(e.message, { status: e.estado });
    throw e;
  }
}
/** Lee un campo de texto del formulario. */
export function campo(f: FormData, nombre: string): string {
  const v = f.get(nombre);
  return typeof v === "string" ? v : "";
}
