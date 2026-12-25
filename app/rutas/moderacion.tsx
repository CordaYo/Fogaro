import { Form, Link } from "react-router";
import type { Route } from "./+types/moderacion";
import { Falla, Pantalla } from "../componentes/base.tsx";
import { MOTIVOS } from "../lib/catalogos.ts";
import { obtenerDb } from "../lib/db.server.ts";
import { campo, intentar, requiereModerador } from "../lib/sesion.server.ts";
import { type Caso, casosAbiertos, casosOcultos, decidir } from "../modulos/confianza.server.ts";

export const meta: Route.MetaFunction = () => [{ title: "Moderación" }];

export async function loader({ context, request }: Route.LoaderArgs) {
  const { id } = requiereModerador(context, request);
  const ocultos = new URL(request.url).searchParams.get("ver") === "ocultos";
  const db = await obtenerDb();
  return { yo: id, ocultos, casos: await (ocultos ? casosOcultos(db) : casosAbiertos(db)) };
}
export async function action({ context, request }: Route.ActionArgs) {
  const yo = requiereModerador(context, request);
  const f = await request.formData();
  const caso = campo(f, "publicacion") + campo(f, "comentario");
  const r = await intentar(async () => {
    await decidir(await obtenerDb(), yo, campo(f, "publicacion"), campo(f, "comentario") || null, campo(f, "accion"), campo(f, "motivo"));
    return null;
  });
  return r ? { caso, ...r.data } : null;
}

const clave = (c: Caso) => c.publicacionId + (c.comentarioId ?? "");
export default function Moderacion({ loaderData: { yo, ocultos, casos }, actionData }: Route.ComponentProps) {
  return (
    <Pantalla titulo="Moderación" volver="/perfil">
      <nav className="pestanas" aria-label="Casos"><Link to="/moderacion" aria-current={ocultos ? undefined : "true"}>Por revisar</Link><Link to="/moderacion?ver=ocultos" aria-current={ocultos ? "true" : undefined}>Ocultos</Link></nav>
      <main className="cuerpo pila" style={{ paddingTop: 20 }}>
        {casos.length === 0 && <p className="suave" role="status">{ocultos ? "No hay nada oculto." : "No hay reportes por revisar."}</p>}
        {casos.map((c) => (
          <article className="nota pila-c" key={clave(c)}>
            <span className="dato">{c.comentarioId ? "Comentario" : "Publicación"} de @{c.autor}{c.reportes > 0 && `, ${c.reportes} ${c.reportes === 1 ? "reporte" : "reportes"}`}</span>
            {c.motivos.length > 0 && <strong className={c.motivos.includes("peligro") ? "error" : undefined}>{c.motivos.map((m) => MOTIVOS[m as keyof typeof MOTIVOS]).join(". ")}</strong>}
            {c.titulo && <h2>{c.titulo}</h2>}
            {c.foto && <img src={`/foto/${c.foto}/m`} alt="Foto reportada" style={{ borderRadius: 4, maxHeight: 260, objectFit: "cover" }} />}
            <p className="texto-libre">{c.texto}</p>
            {c.autorId === yo ? <p className="suave">Es tuyo. Tiene que resolverlo otra persona.</p> : (
              <Form method="post" className="pila-c">
                <input type="hidden" name="publicacion" value={c.publicacionId} /><input type="hidden" name="comentario" value={c.comentarioId ?? ""} />
                <label htmlFor={`m-${clave(c)}`}>Motivo <span className="suave" style={{ fontWeight: 400 }}>({ocultos ? "lo verá su autor" : "si lo ocultas, lo verá su autor"})</span></label>
                <input className="entrada" id={`m-${clave(c)}`} name="motivo" minLength={5} maxLength={500} required />
                {actionData?.caso === clave(c) && <Falla de={{ error: actionData.error }} />}
                <div className="fila">
                  {ocultos ? <button className="boton oscuro menor" name="accion" value="restituir">Volver a mostrar</button> : (
                    <><button className="boton menor" name="accion" value="ocultar">Ocultar</button><button className="boton linea menor" name="accion" value="desestimar">Dejar como está</button></>
                  )}
                </div>
              </Form>
            )}
          </article>
        ))}
      </main>
    </Pantalla>
  );
}
