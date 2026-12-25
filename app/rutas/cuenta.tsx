import { Form, Link } from "react-router";
import type { Route } from "./+types/cuenta";
import { Pantalla } from "../componentes/base.tsx";
import { obtenerDb } from "../lib/db.server.ts";
import { campo, requiereMiembro } from "../lib/sesion.server.ts";
import { bloqueadas, desbloquear } from "../modulos/confianza.server.ts";
import { reiniciar } from "../modulos/intereses.server.ts";

export const meta: Route.MetaFunction = () => [{ title: "Mi cuenta" }];

export async function loader({ context, request }: Route.LoaderArgs) {
  const { id } = requiereMiembro(context, request);
  return { bloqueadas: await bloqueadas(await obtenerDb(), id) };
}
export async function action({ context, request }: Route.ActionArgs) {
  const { id } = requiereMiembro(context, request);
  const f = await request.formData();
  const db = await obtenerDb();
  if (f.get("intencion") === "desbloquear") await desbloquear(db, id, campo(f, "persona"));
  if (f.get("intencion") !== "reiniciar") return { mensaje: "" };
  await reiniciar(db, id);
  return { mensaje: "Listo. Tu inicio parte de cero." };
}

export default function Cuenta({ loaderData, actionData }: Route.ComponentProps) {
  return (
    <Pantalla titulo="Mi cuenta" volver="/perfil">
      <main className="cuerpo pila" style={{ gap: 32 }}>
        <section className="pila-c">
          <h2>Tu inicio</h2><p className="suave">Fogaro ordena tu inicio con tus respuestas y con lo que haces aquí. Nadie más lo ve.</p>
          <div className="fila envuelve" style={{ gap: "0 20px" }}><Link className="enlace" to="/intereses">Cambiar mis respuestas</Link><Form method="post"><button className="enlace" name="intencion" value="reiniciar">Partir de cero</button></Form></div>
          {actionData?.mensaje && <p role="status">{actionData.mensaje}</p>}
        </section>
        <section className="pila-c">
          <h2>Personas bloqueadas</h2>
          {loaderData.bloqueadas.length === 0 && <p className="suave">No has bloqueado a nadie.</p>}
          {loaderData.bloqueadas.map((b) => <Form method="post" className="fila entre" key={b.id}><span>@{b.nickname}</span><input type="hidden" name="persona" value={b.id} /><button className="enlace" name="intencion" value="desbloquear">Desbloquear</button></Form>)}
        </section>
        <section className="pila-c">
          <h2>Sesión</h2>
          <Form method="post" action="/salir" className="fila envuelve" style={{ gap: 10 }}><button className="boton oscuro menor">Salir</button><button className="boton linea menor" name="todas" value="1">Salir de todos mis dispositivos</button></Form>
        </section>
      </main>
    </Pantalla>
  );
}
