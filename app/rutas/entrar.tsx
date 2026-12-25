import { Form, redirect, useNavigation } from "react-router";
import type { Route } from "./+types/entrar";
import { Campo, Falla, Marca } from "../componentes/base.tsx";
import { obtenerDb } from "../lib/db.server.ts";
import { ErrorDeUso } from "../lib/errores.ts";
import { campo, intentar, ponerCookie, visita } from "../lib/sesion.server.ts";
import { rutaInterna } from "../lib/texto.ts";
import { crearCodigo, crearSesion, entrarConCodigo, normalizarCorreo } from "../modulos/identidad.server.ts";

export const meta: Route.MetaFunction = () => [{ title: "Entrar a Fogaro" }];
const DEMO = ["ana_demo", "beto_demo", "caro_demo", "mod_demo"];

export function loader({ context, request }: Route.LoaderArgs) {
  const volver = rutaInterna(new URL(request.url).searchParams.get("volver"));
  if (visita(context).miembro) throw redirect(volver);
  return { volver, demo: import.meta.env.DEV ? DEMO : [] };
}

export async function action({ request }: Route.ActionArgs) {
  const f = await request.formData();
  const db = await obtenerDb();
  const volver = rutaInterna(campo(f, "volver"));
  const entrar = async (token: string) => redirect(volver, { headers: { "Set-Cookie": await ponerCookie(token) } });

  // Acceso directo a las personas ficticias. Esta rama no existe en la versión compilada.
  if (import.meta.env.DEV && f.get("demo")) {
    const [p] = await db.q<{ id: string }>("select id from perfil where nickname = $1 and nickname like '%\\_demo'", [campo(f, "demo")]);
    if (p) return entrar(await crearSesion(db, p.id));
  }
  return intentar(async () => {
    const correo = normalizarCorreo(campo(f, "correo"));
    if (f.get("paso") === "codigo") {
      try {
        return await entrar(await entrarConCodigo(db, correo, campo(f, "codigo").replace(/\D/g, "")));
      } catch (e) {
        if (e instanceof ErrorDeUso) return { ok: false, correo, error: e.message, campo: "codigo" };
        throw e;
      }
    }
    if (!import.meta.env.DEV) throw new ErrorDeUso("El envío de códigos por correo todavía no está conectado.", { estado: 503 });
    return { ok: true, correo, codigoDemo: await crearCodigo(db, correo) };
  });
}

export default function Entrar({ loaderData: { volver, demo }, actionData }: Route.ComponentProps) {
  const ocupado = useNavigation().state !== "idle";
  const correo = actionData && "correo" in actionData ? actionData.correo : null;
  const codigoDemo = actionData && "codigoDemo" in actionData ? actionData.codigoDemo : null;
  return (
    <main className="angosto">
      <Marca grande />
      {correo ? (
        <Form method="post" className="pila" key="codigo">
          <div className="pila-c"><h1>Escribe tu código</h1><p className="suave">Son seis números y sirve por 10 minutos. Va dirigido a {correo}.</p></div>
          {codigoDemo && <p className="demo">Modo de desarrollo: no se envía ningún correo. Tu código es <strong style={{ fontFamily: "var(--datos)" }}>{codigoDemo}</strong>.</p>}
          <input type="hidden" name="paso" value="codigo" /><input type="hidden" name="correo" value={correo} /><input type="hidden" name="volver" value={volver} />
          <Campo nombre="codigo" etiqueta="Código" de={actionData} className="mono" inputMode="numeric" autoComplete="one-time-code" maxLength={7} required autoFocus />
          <button className="boton" disabled={ocupado}>Entrar</button>
          <a className="enlace" href={`/entrar?volver=${encodeURIComponent(volver)}`}>Usar otro correo o pedir otro código</a>
        </Form>
      ) : (
        <Form method="post" className="pila" key="correo">
          <div className="pila-c"><h1>Entra o crea tu cuenta</h1><p className="suave">Usamos un código en vez de una contraseña.</p></div>
          <input type="hidden" name="volver" value={volver} />
          <Campo nombre="correo" etiqueta="Correo" de={actionData} type="email" autoComplete="email" required />
          <Falla de={actionData} />
          <button className="boton" disabled={ocupado}>Pedir mi código</button>
        </Form>
      )}
      {demo.length > 0 && (
        <Form method="post" className="demo pila-c">
          <input type="hidden" name="volver" value={volver} />
          <strong>Entrar como una persona ficticia</strong>
          <div className="chips">{demo.map((n) => <button key={n} className="chip" name="demo" value={n}>@{n}</button>)}</div>
        </Form>
      )}
    </main>
  );
}
