import { redirect } from "react-router";
import type { Route } from "./+types/salir";
import { obtenerDb } from "../lib/db.server.ts";
import { campo, quitarCookie, visita } from "../lib/sesion.server.ts";
import { cerrarSesion, cerrarTodas } from "../modulos/identidad.server.ts";

export const loader = () => redirect("/");

export async function action({ request, context }: Route.ActionArgs) {
  const { token, miembro } = visita(context);
  const db = await obtenerDb();
  if (miembro && campo(await request.formData(), "todas")) await cerrarTodas(db, miembro.id);
  else if (token) await cerrarSesion(db, token);
  return redirect("/", { headers: { "Set-Cookie": await quitarCookie() } });
}
