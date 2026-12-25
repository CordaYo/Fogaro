import { Form, redirect, useNavigation } from "react-router";
import type { Route } from "./+types/crear-perfil";
import { Campo, Falla, Marca } from "../componentes/base.tsx";
import { obtenerDb } from "../lib/db.server.ts";
import { campo, intentar, requiereCuenta } from "../lib/sesion.server.ts";
import { crearPerfil } from "../modulos/identidad.server.ts";

export const meta: Route.MetaFunction = () => [{ title: "Crea tu perfil" }];

export function loader({ context, request }: Route.LoaderArgs) {
  if (requiereCuenta(context, request).nickname) throw redirect("/inicio");
  return null;
}
export async function action({ context, request }: Route.ActionArgs) {
  const { id } = requiereCuenta(context, request);
  const f = await request.formData();
  return intentar(async () => {
    await crearPerfil(await obtenerDb(), id, { nickname: campo(f, "nickname"), bio: campo(f, "bio"), mayor: !!f.get("mayor"), normas: !!f.get("normas") });
    return redirect("/intereses?primera=1");
  });
}

export default function CrearPerfil({ actionData }: Route.ComponentProps) {
  return (
    <main className="angosto">
      <Marca />
      <Form method="post" className="pila">
        <div className="pila-c"><h1>¿Cómo te van a conocer?</h1><p className="suave">No pedimos tu nombre real. Tu correo no lo ve nadie más.</p></div>
        <Campo nombre="nickname" etiqueta="Nickname" de={actionData} autoComplete="username" autoCapitalize="none" spellCheck={false} maxLength={24} required placeholder="pancho_al_carbon" />
        <Campo nombre="bio" etiqueta="Sobre ti" ayuda="(opcional)" de={actionData} filas={2} maxLength={160} />
        <div>
          <label className="casilla"><input type="checkbox" name="mayor" value="1" /><span>Tengo 18 años o más.</span></label><Falla de={actionData} campo="mayor" />
          <label className="casilla"><input type="checkbox" name="normas" value="1" /><span>Acepto las normas: publico cosas mías, trato bien a los demás y cuido la seguridad cuando doy un consejo.</span></label><Falla de={actionData} campo="normas" />
        </div>
        <Falla de={actionData} />
        <button className="boton" disabled={useNavigation().state !== "idle"}>Seguir</button>
      </Form>
    </main>
  );
}
