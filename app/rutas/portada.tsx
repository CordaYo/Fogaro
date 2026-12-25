import { data, Link } from "react-router";
import type { Route } from "./+types/portada";
import { Marca } from "../componentes/base.tsx";
import { FotoDe, nombreDe } from "../componentes/publicaciones.tsx";
import { RESULTADOS } from "../lib/catalogos.ts";
import { obtenerDb } from "../lib/db.server.ts";
import { MARCA } from "../lib/marca.ts";
import { visita } from "../lib/sesion.server.ts";
import { loUltimo } from "../modulos/contenido.server.ts";

export const meta: Route.MetaFunction = () => [{ title: `${MARCA.nombre} ${MARCA.extension}` }, { name: "description", content: MARCA.descripcion }];

export async function loader({ context }: Route.LoaderArgs) {
  const { lista } = await loUltimo(await obtenerDb(), null, null);
  return data({ entro: !!visita(context).miembro, muestra: lista.filter((t) => t.fotos.length).slice(0, 3) });
}

export default function Portada({ loaderData: { entro, muestra } }: Route.ComponentProps) {
  const entrar = <Link className="boton" to={entro ? "/inicio" : "/entrar"}>{entro ? "Ir a mi inicio" : "Quiero ser parte de Fogaro"}</Link>;
  return (
    <div className="portada">
      <header className="ancho fila entre" style={{ paddingBlock: 16 }}><Marca />{!entro && <Link className="enlace" to="/entrar">Entrar</Link>}</header>
      <main>
        <div className="hero">
          <img src="/marca/portada.jpg" alt="" width={1600} height={900} fetchPriority="high" />
          <div className="ancho"><h1>{MARCA.lema}</h1><p>{MARCA.descripcion}</p>{entrar}</div>
        </div>
        <section><div className="ancho pila">
          <h2>Encuentra lo tuyo desde el primer día</h2>
          <p className="suave" style={{ fontSize: 19, maxWidth: "36em" }}>Cuéntanos con qué cocinas y qué te gusta. Tu inicio parte de ahí y cambia con lo que vas probando.</p>
          <div className="rejilla">
            {muestra.map((t) => <Link key={t.id} to={`/p/${t.id}`} className="pila-c"><FotoDe t={t} alt="" /><span className="dato">{t.tipo === "receta" ? "Receta" : "Foto"} de @{t.autor}</span><h3 style={{ fontSize: 24 }}>{t.titulo || t.texto || nombreDe(t)}</h3></Link>)}
          </div>
        </div></section>
        <section className="amarilla"><div className="ancho rejilla" style={{ alignItems: "center" }}>
          <div className="pila-c"><h2>¿Lo probaste? Cuéntalo.</h2><p style={{ fontSize: 19 }}>Cada receta mejora con quienes la intentan. También cuando no resulta.</p></div>
          <ul>{Object.values(RESULTADOS).map((r) => <li key={r}>{r}</li>)}</ul>
        </div></section>
        <section><div className="ancho pila centro" style={{ display: "flex" }}>
          <img src="/marca/isotipo.png" alt="" style={{ height: 110 }} /><h2>Sé de los primeros</h2>
          <p className="suave" style={{ fontSize: 19 }}>Partimos en Chile, con un grupo chico y para mayores de 18 años.</p>{entrar}
        </div></section>
      </main>
    </div>
  );
}
