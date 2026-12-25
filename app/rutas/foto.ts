import type { Route } from "./+types/foto";
import { obtenerDb } from "../lib/db.server.ts";
import { almacen, nombreFoto } from "../lib/fotos.server.ts";
import { visita } from "../lib/sesion.server.ts";
import { puedeVerFoto } from "../modulos/contenido.server.ts";

/** Entrega una foto solo a quien puede ver su publicación. El navegador vuelve a preguntar cada vez. */
export async function loader({ context, request, params: { id, tamano } }: Route.LoaderArgs) {
  const { miembro } = visita(context);
  const nada = () => new Response(null, { status: 404 });
  if (tamano !== "g" && tamano !== "m") return nada();
  const permitido = miembro?.moderador || (await puedeVerFoto(await obtenerDb(), miembro?.nickname ? miembro.id : null, id));
  if (!permitido || !/^[0-9a-f-]{36}$/.test(id)) return nada();
  const headers = { ETag: `"${id}-${tamano}"`, "Cache-Control": "private, no-cache", "Content-Type": "image/webp" };
  if (request.headers.get("If-None-Match") === headers.ETag) return new Response(null, { status: 304, headers });
  const datos = await almacen.leer(nombreFoto(id, tamano));
  return datos ? new Response(new Uint8Array(datos), { headers }) : nada();
}
