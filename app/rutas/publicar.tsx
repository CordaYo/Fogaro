import { randomUUID } from "node:crypto";
import { Form, Link, redirect, useNavigation } from "react-router";
import type { Route } from "./+types/publicar";
import { Falla, Pantalla } from "../componentes/base.tsx";
import { CamposPublicacion, ElegirFotos } from "../componentes/formulario-publicacion.tsx";
import { obtenerDb } from "../lib/db.server.ts";
import { ErrorDeUso } from "../lib/errores.ts";
import { leerBorrador, leerEnvio } from "../lib/formulario.server.ts";
import { borrarFotos, type FotoLista, procesarFoto } from "../lib/fotos.server.ts";
import { campo, intentar, requiereMiembro } from "../lib/sesion.server.ts";
import { esId } from "../lib/texto.ts";
import { publicar, revisar, yaEnviada } from "../modulos/contenido.server.ts";
import { etiquetas } from "../modulos/intereses.server.ts";

export const meta: Route.MetaFunction = () => [{ title: "Nueva publicación" }];

export async function loader({ context, request }: Route.LoaderArgs) {
  requiereMiembro(context, request);
  return { tipo: new URL(request.url).searchParams.get("tipo") === "receta" ? ("receta" as const) : ("foto" as const), etiquetas: await etiquetas(await obtenerDb()), clave: randomUUID() };
}
export const shouldRevalidate = ({ formMethod, defaultShouldRevalidate }: { formMethod?: string; defaultShouldRevalidate: boolean }) => (formMethod === "POST" ? false : defaultShouldRevalidate);

export async function action({ context, request }: Route.ActionArgs) {
  const { id: autor } = requiereMiembro(context, request);
  return intentar(async () => {
    const f = await leerEnvio(request);
    const db = await obtenerDb();
    const clave = campo(f, "clave");
    if (!esId(clave)) throw new ErrorDeUso("Vuelve a abrir esta página y prueba de nuevo.");
    const previa = await yaEnviada(db, autor, clave);
    if (previa) return redirect(`/p/${previa}`);

    const borrador = leerBorrador(f, f.get("tipo") === "receta" ? "receta" : "foto");
    const archivos = f.getAll("fotos").filter((a): a is File => a instanceof File && a.size > 0);
    revisar(borrador, archivos.length); // antes de procesar imágenes

    const fotos: FotoLista[] = [];
    let quedo = false;
    try {
      // De a una, para no llenar la memoria del servidor.
      for (const a of archivos) fotos.push(await procesarFoto(Buffer.from(await a.arrayBuffer())));
      const { id, nueva } = await publicar(db, autor, borrador, fotos, clave);
      quedo = nueva;
      return redirect(`/p/${id}`);
    } finally {
      if (!quedo) await borrarFotos(fotos.map((x) => x.id));
    }
  });
}

export default function Publicar({ loaderData: { tipo, etiquetas: todas, clave }, actionData }: Route.ComponentProps) {
  const ocupado = useNavigation().formMethod === "POST";
  return (
    <Pantalla titulo="Nueva publicación" volver="/inicio" nav={false}>
      <Form method="post" encType="multipart/form-data" style={{ display: "contents" }}>
        <main className="cuerpo pila">
          <nav className="dos" aria-label="Qué vas a publicar">
            <Link replace className="chip" to="/publicar" aria-current={tipo === "foto" ? "true" : undefined}>Solo foto</Link>
            <Link replace className="chip" to="/publicar?tipo=receta" aria-current={tipo === "receta" ? "true" : undefined}>Receta</Link>
          </nav>
          <input type="hidden" name="tipo" value={tipo} />
          <input type="hidden" name="clave" value={clave} />
          <ElegirFotos de={actionData} obligatoria={tipo === "foto"} />
          <CamposPublicacion tipo={tipo} etiquetas={todas} de={actionData} />
          <Falla de={actionData} />
        </main>
        <div className="pie-fijo"><button className="boton" disabled={ocupado}>{ocupado ? "Publicando…" : tipo === "receta" ? "Publicar receta" : "Publicar foto"}</button></div>
      </Form>
    </Pantalla>
  );
}
