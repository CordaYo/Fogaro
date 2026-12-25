import { Form, Link } from "react-router";
import type { Route } from "./+types/buscar";
import { Icono, Pantalla } from "../componentes/base.tsx";
import { Losas } from "../componentes/publicaciones.tsx";
import { obtenerDb } from "../lib/db.server.ts";
import { requiereMiembro } from "../lib/sesion.server.ts";
import { buscar } from "../modulos/contenido.server.ts";
import { etiquetas } from "../modulos/intereses.server.ts";

export const meta: Route.MetaFunction = () => [{ title: "Buscar en Fogaro" }];

export async function loader({ context, request }: Route.LoaderArgs) {
  const { id } = requiereMiembro(context, request);
  const s = new URL(request.url).searchParams;
  const q = (s.get("q") ?? "").slice(0, 80);
  const tema = s.get("tema") ?? "";
  const db = await obtenerDb();
  const [pagina, todas] = await Promise.all([buscar(db, id, q, tema || null, s.get("cursor")), etiquetas(db)]);
  return { pagina, q, tema, todas };
}

const PRIMERO = ["recetas", "tutoriales", "parrillas"];
export default function Buscar({ loaderData: { pagina, q, tema, todas } }: Route.ComponentProps) {
  const ruta = (t: string) => { const s = new URLSearchParams([["q", q], ["tema", t]].filter((x) => x[1]) as [string, string][]); return s.size ? `/buscar?${s}` : "/buscar"; };
  const filtros = [...todas.filter((e) => PRIMERO.includes(e.id)), ...todas.filter((e) => e.tipo !== "contenido")];
  return (
    <Pantalla>
      <main>
        <div className="cuerpo pila-c" style={{ gap: 14, paddingBlock: 20 }}>
          <Form role="search" className="pila-c" style={{ gap: 14 }}>
            <h1><label htmlFor="q" style={{ font: "inherit" }}>¿Qué vas a hacer hoy?</label></h1>
            {tema && <input type="hidden" name="tema" value={tema} />}
            <div className="fila"><input key={q} className="entrada" id="q" name="q" type="search" defaultValue={q} maxLength={80} placeholder="Corte, fuego o técnica" /><button className="boton oscuro" style={{ padding: 0, width: 52, flex: "none" }} aria-label="Buscar"><Icono de="buscar" /></button></div>
          </Form>
          <nav className="chips desliza" aria-label="Filtros">
            <Link className="chip" to={ruta("")} aria-current={tema ? undefined : "true"}>Todo</Link>
            {filtros.map((e) => <Link key={e.id} className="chip" to={ruta(e.id)} aria-current={tema === e.id ? "true" : undefined}>{e.nombre}</Link>)}
          </nav>
        </div>
        {pagina.lista.length ? <Losas pagina={pagina} base={ruta(tema)} /> : <div className="cuerpo pila-c" role="status"><h2>No encontramos nada con eso</h2><p className="suave">Prueba con otra palabra o quita el filtro.</p></div>}
      </main>
    </Pantalla>
  );
}
