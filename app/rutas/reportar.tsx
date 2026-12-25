import { Form, Link } from "react-router";
import type { Route } from "./+types/reportar";
import { Falla, Pantalla } from "../componentes/base.tsx";
import { nombreDe } from "../componentes/publicaciones.tsx";
import { MOTIVOS } from "../lib/catalogos.ts";
import { obtenerDb } from "../lib/db.server.ts";
import { noExiste } from "../lib/errores.ts";
import { campo, cargar, intentar, requiereMiembro } from "../lib/sesion.server.ts";
import { reportar } from "../modulos/confianza.server.ts";
import { detalle } from "../modulos/contenido.server.ts";

export const meta: Route.MetaFunction = () => [{ title: "Reportar" }];

export async function loader({ context, request, params }: Route.LoaderArgs) {
  const { id } = requiereMiembro(context, request);
  const cual = new URL(request.url).searchParams.get("comentario");
  return cargar(async () => {
    const p = await detalle(await obtenerDb(), id, params.id);
    const c = cual ? p.hilo.find((x) => x.id === cual) : null;
    if (cual && !c) throw noExiste();
    return { comentario: c?.id ?? "", que: c ? `«${c.texto}», de @${c.autor}` : nombreDe(p) };
  });
}
export async function action({ context, request, params }: Route.ActionArgs) {
  const { id } = requiereMiembro(context, request);
  const f = await request.formData();
  return intentar(async () => {
    await reportar(await obtenerDb(), id, params.id, campo(f, "comentario") || null, campo(f, "motivo"));
    return { ok: true };
  });
}

export default function Reportar({ loaderData: { comentario, que }, actionData, params }: Route.ComponentProps) {
  const listo = actionData?.ok;
  return (
    <Pantalla titulo="Reportar" volver={`/p/${params.id}`} nav={false}>
      <main className="cuerpo pila">
        {listo ? (
          <><h2 role="status">Gracias por avisar</h2><p>Lo va a revisar una persona. No le diremos a nadie que fuiste tú.</p><Link className="boton" to="/inicio">Volver al inicio</Link></>
        ) : (
          <Form method="post" className="pila">
            <div className="pila-c"><h2>¿Qué pasa con esto?</h2><p className="suave recorte">{que}</p></div>
            <input type="hidden" name="comentario" value={comentario} />
            <fieldset aria-label="Motivo" className="pila-c">{Object.entries(MOTIVOS).map(([k, v]) => <label className="chip" key={k}><input type="radio" name="motivo" value={k} required />{v}</label>)}</fieldset>
            <Falla de={actionData} campo="motivo" /><Falla de={actionData} />
            <button className="boton">Enviar reporte</button>
          </Form>
        )}
      </main>
    </Pantalla>
  );
}
