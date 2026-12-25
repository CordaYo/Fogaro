import { Form, redirect, useNavigation } from "react-router";
import type { Route } from "./+types/editar";
import { Falla, Pantalla } from "../componentes/base.tsx";
import { CamposPublicacion } from "../componentes/formulario-publicacion.tsx";
import { obtenerDb } from "../lib/db.server.ts";
import { noExiste } from "../lib/errores.ts";
import { leerBorrador } from "../lib/formulario.server.ts";
import { campo, cargar, intentar, requiereMiembro } from "../lib/sesion.server.ts";
import { detalle, editar } from "../modulos/contenido.server.ts";
import { etiquetas } from "../modulos/intereses.server.ts";

export const meta: Route.MetaFunction = () => [{ title: "Editar publicación" }];

export async function loader({ context, request, params }: Route.LoaderArgs) {
  const { id } = requiereMiembro(context, request);
  const db = await obtenerDb();
  const p = await cargar(async () => {
    const d = await detalle(db, id, params.id);
    if (!d.mia) throw noExiste();
    return d;
  });
  const { tipo, version, titulo, texto, pasos, ingredientes, visibilidad, etiquetas: temas, pesoG, fuegoId, minutos, reposo } = p;
  return { tipo, version, valor: { titulo, texto, pasos, ingredientes, visibilidad, etiquetas: temas, pesoG, fuego: fuegoId, minutos, reposo }, todas: await etiquetas(db) };
}
export async function action({ context, request, params }: Route.ActionArgs) {
  const { id } = requiereMiembro(context, request);
  const f = await request.formData();
  return intentar(async () => {
    await editar(await obtenerDb(), id, params.id, Number(campo(f, "version")), leerBorrador(f, f.get("tipo") === "receta" ? "receta" : "foto"));
    return redirect(`/p/${params.id}`);
  });
}
/** Si hubo un error, se conserva la versión que la persona estaba editando. */
export const shouldRevalidate = () => false;

export default function Editar({ loaderData: { tipo, version, valor, todas }, actionData, params }: Route.ComponentProps) {
  return (
    <Pantalla titulo="Editar publicación" volver={`/p/${params.id}`} nav={false}>
      <Form method="post" style={{ display: "contents" }}>
        <main className="cuerpo pila">
          <input type="hidden" name="tipo" value={tipo} /><input type="hidden" name="version" value={version} />
          <CamposPublicacion tipo={tipo} etiquetas={todas} valor={valor} de={actionData} />
          <p className="suave chico">Para cambiar las fotos, elimina la publicación y créala de nuevo.</p>
          <Falla de={actionData} />
        </main>
        <div className="pie-fijo"><button className="boton" disabled={useNavigation().state !== "idle"}>Guardar cambios</button></div>
      </Form>
    </Pantalla>
  );
}
