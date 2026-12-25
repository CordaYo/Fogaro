import { Link, type ShouldRevalidateFunctionArgs } from "react-router";
import type { Route } from "./+types/inicio";
import { Icono, Marca, Pantalla } from "../componentes/base.tsx";
import { Lista } from "../componentes/publicaciones.tsx";
import { obtenerDb } from "../lib/db.server.ts";
import { requiereMiembro } from "../lib/sesion.server.ts";
import { loUltimo, paraTi } from "../modulos/contenido.server.ts";
import { sinLeer } from "../modulos/interaccion.server.ts";

export const meta: Route.MetaFunction = () => [{ title: "Inicio, Fogaro" }];

export async function loader({ context, request }: Route.LoaderArgs) {
  const { id } = requiereMiembro(context, request);
  const s = new URL(request.url).searchParams;
  const ultimo = s.get("orden") === "ultimo";
  const db = await obtenerDb();
  const [pagina, avisos] = await Promise.all([ultimo ? loUltimo(db, id, s.get("cursor")) : paraTi(db, id, s.get("cursor"), s.has("nuevo")), sinLeer(db, id)]);
  return { pagina, avisos, ultimo };
}

/** Dar una brasa o guardar no debe volver a cargar la lista mientras alguien la recorre. */
export const shouldRevalidate = ({ formAction, defaultShouldRevalidate }: ShouldRevalidateFunctionArgs) => (formAction?.startsWith("/p/") ? false : defaultShouldRevalidate);

export default function Inicio({ loaderData: { pagina, avisos, ultimo } }: Route.ComponentProps) {
  return (
    <Pantalla>
      <header className="barra">
        <Marca />
        <Link to="/actividad" className="icono-boton" style={{ marginRight: -10 }} aria-label={avisos ? `Actividad, ${avisos} sin leer` : "Actividad"}><Icono de="campana" lado={24} />{avisos > 0 && <span className="punto" />}</Link>
      </header>
      <nav className="pestanas" aria-label="Orden del inicio">
        <Link to="/inicio" aria-current={ultimo ? undefined : "true"}>Para ti</Link>
        <Link to="/inicio?orden=ultimo" aria-current={ultimo ? "true" : undefined}>Lo último</Link>
      </nav>
      <main>
        <h1 className="oculto-visual">{ultimo ? "Lo último" : "Para ti"}</h1>
        {pagina.lista.length ? <Lista key={String(ultimo)} pagina={pagina} base={ultimo ? "/inicio?orden=ultimo" : "/inicio"} /> : (
          <div className="cuerpo pila" style={{ paddingTop: 40 }}><h2>Todavía no hay publicaciones para mostrarte</h2><Link className="boton" to="/publicar">Publicar la primera</Link></div>
        )}
        {!ultimo && pagina.lista.length > 0 && <p className="cuerpo centro" style={{ display: "flex", paddingTop: 12 }}><Link className="enlace" to="/inicio?nuevo=1">Actualizar mi inicio</Link></p>}
      </main>
    </Pantalla>
  );
}
