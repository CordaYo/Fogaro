import { Link } from "react-router";
import type { Route } from "./+types/perfil";
import { Avatar, Pantalla } from "../componentes/base.tsx";
import { Cuadros } from "../componentes/publicaciones.tsx";
import { obtenerDb } from "../lib/db.server.ts";
import { requiereMiembro } from "../lib/sesion.server.ts";
import { dePerfil, guardadas } from "../modulos/contenido.server.ts";
import { elegidas, etiquetas } from "../modulos/intereses.server.ts";

export const meta: Route.MetaFunction = () => [{ title: "Tu perfil" }];

export async function loader({ context, request }: Route.LoaderArgs) {
  const { id, nickname, bio, moderador } = requiereMiembro(context, request);
  const s = new URL(request.url).searchParams;
  const enGuardados = s.get("ver") === "guardados";
  const db = await obtenerDb();
  const [pagina, mias, todas] = await Promise.all([enGuardados ? guardadas(db, id, s.get("cursor")) : dePerfil(db, id, id, s.get("cursor")), elegidas(db, id), etiquetas(db)]);
  return { nickname, bio, moderador, enGuardados, pagina, temas: todas.filter((e) => mias.includes(e.id)).map((e) => e.nombre) };
}

export default function Perfil({ loaderData: { nickname, bio, moderador, enGuardados, pagina, temas } }: Route.ComponentProps) {
  return (
    <Pantalla>
      <main>
        <div className="cuerpo pila" style={{ paddingBlock: 20, gap: 16 }}>
          <div className="fila entre" style={{ alignItems: "flex-start" }}><Avatar nombre={nickname} grande /><div className="fila" style={{ gap: 18 }}>{moderador && <Link className="enlace" to="/moderacion">Moderar</Link>}<Link className="enlace" to="/cuenta">Mi cuenta</Link></div></div>
          <div className="pila-c" style={{ gap: 4 }}><h1 style={{ fontSize: 26 }}>@{nickname}</h1>{bio && <p className="suave">{bio}</p>}</div>
          <section>
            <div className="fila entre"><strong style={{ fontSize: 15 }}>Tus intereses, solo tú los ves</strong><Link className="enlace" to="/intereses">Cambiar</Link></div>
            <div className="chips">{temas.length ? temas.map((t) => <span className="tema" key={t}>{t}</span>) : <span className="suave">Aún no eliges ninguno.</span>}</div>
          </section>
        </div>
        <nav className="pestanas" aria-label="Contenido del perfil"><Link preventScrollReset to="/perfil" aria-current={enGuardados ? undefined : "true"}>Publicaciones</Link><Link preventScrollReset to="/perfil?ver=guardados" aria-current={enGuardados ? "true" : undefined}>Guardados</Link></nav>
        {pagina.lista.length ? <Cuadros key={String(enGuardados)} pagina={pagina} base={enGuardados ? "/perfil?ver=guardados" : "/perfil"} /> : <p className="cuerpo suave" style={{ paddingTop: 24 }}>{enGuardados ? "Lo que guardes aparece aquí. Solo tú lo ves." : "Todavía no publicas nada."}</p>}
      </main>
    </Pantalla>
  );
}
