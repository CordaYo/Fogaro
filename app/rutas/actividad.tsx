import { Link } from "react-router";
import type { Route } from "./+types/actividad";
import { Avatar, Icono, Pantalla } from "../componentes/base.tsx";
import { obtenerDb } from "../lib/db.server.ts";
import { requiereMiembro } from "../lib/sesion.server.ts";
import { haceCuanto } from "../lib/texto.ts";
import { actividad, type Aviso, marcarLeidos } from "../modulos/interaccion.server.ts";

export const meta: Route.MetaFunction = () => [{ title: "Actividad" }];

export async function loader({ context, request }: Route.LoaderArgs) {
  const { id } = requiereMiembro(context, request);
  const db = await obtenerDb();
  const avisos = await actividad(db, id);
  await marcarLeidos(db, id);
  return { avisos, ahora: new Date().toISOString() };
}

function frase(a: Aviso): string {
  const que = a.titulo ? `«${a.titulo}»` : "tu foto";
  switch (a.tipo) {
    case "brasa": return a.otras ? `y ${a.otras === 1 ? "otra persona" : `otras ${a.otras} personas`} le dieron una brasa a ${que}.` : `le dio una brasa a ${que}.`;
    case "comentario": return `comentó en ${que}: ${a.detalle}`;
    case "respuesta": return `te respondió: ${a.detalle}`;
    case "prueba": return `probó ${que}: ${a.detalle}.`;
    default: return a.detalle;
  }
}
export default function Actividad({ loaderData: { avisos, ahora } }: Route.ComponentProps) {
  return (
    <Pantalla titulo="Actividad" volver="/inicio">
      <main>
        {avisos.length === 0 && <p className="cuerpo suave">Aquí verás cuando alguien comente, pruebe o le dé una brasa a lo tuyo.</p>}
        {avisos.map((a) => (
          <Link key={a.id} className={a.nuevo ? "aviso nuevo" : "aviso"} to={a.publicacionId ? `/p/${a.publicacionId}${["comentario", "respuesta"].includes(a.tipo) ? "#comentarios" : ""}` : "/actividad"}>
            {a.actor ? <Avatar nombre={a.actor} /> : <span className="avatar"><Icono de="campana" lado={18} /></span>}
            <span><span className="recorte">{a.actor ? <strong>@{a.actor}</strong> : <strong>Moderación.</strong>} {frase(a)}</span><span className="suave chico">{haceCuanto(a.creadoEn, new Date(ahora))}</span></span>
          </Link>
        ))}
      </main>
    </Pantalla>
  );
}
