import { Form, redirect } from "react-router";
import type { Route } from "./+types/usuario";
import { Avatar, Pantalla } from "../componentes/base.tsx";
import { Cuadros } from "../componentes/publicaciones.tsx";
import { obtenerDb } from "../lib/db.server.ts";
import { campo, cargar, intentar, requiereMiembro } from "../lib/sesion.server.ts";
import { bloquear } from "../modulos/confianza.server.ts";
import { dePerfil, perfilPublico } from "../modulos/contenido.server.ts";

export const meta: Route.MetaFunction = ({ params }) => [{ title: `@${params.nickname}, Fogaro` }];

export async function loader({ context, request, params }: Route.LoaderArgs) {
  const { id } = requiereMiembro(context, request);
  const db = await obtenerDb();
  const p = await cargar(() => perfilPublico(db, id, params.nickname));
  if (p.id === id) throw redirect("/perfil");
  return { p, pagina: await dePerfil(db, id, p.id, new URL(request.url).searchParams.get("cursor")) };
}
export async function action({ context, request }: Route.ActionArgs) {
  const { id } = requiereMiembro(context, request);
  const f = await request.formData();
  return intentar(async () => {
    await bloquear(await obtenerDb(), id, campo(f, "persona"));
    return redirect("/inicio?nuevo=1");
  });
}

export default function Usuario({ loaderData: { p, pagina } }: Route.ComponentProps) {
  return (
    <Pantalla titulo={`@${p.nickname}`} volver="/inicio">
      <main>
        <div className="cuerpo pila-c" style={{ paddingBottom: 20 }}>
          <Avatar nombre={p.nickname} grande />
          {p.bio && <p>{p.bio}</p>}
          <details className="confirma"><summary className="enlace">Bloquear</summary><Form method="post" className="pila-c nota"><input type="hidden" name="persona" value={p.id} /><p>No verán nada el uno del otro. No le avisaremos.</p><button className="boton menor" style={{ alignSelf: "flex-start" }}>Sí, bloquear</button></Form></details>
        </div>
        {pagina.lista.length ? <Cuadros key={p.id} pagina={pagina} base={`/u/${p.nickname}`} /> : <p className="cuerpo suave">Todavía no publica nada.</p>}
      </main>
    </Pantalla>
  );
}
