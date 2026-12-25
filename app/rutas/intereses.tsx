import { useRef, useState } from "react";
import { Form, Link, redirect } from "react-router";
import type { Route } from "./+types/intereses";
import { Icono } from "../componentes/base.tsx";
import { NIVELES, type Nivel } from "../lib/catalogos.ts";
import { obtenerDb } from "../lib/db.server.ts";
import { campo, requiereMiembro } from "../lib/sesion.server.ts";
import { elegidas, etiquetas, leerNivel, responder } from "../modulos/intereses.server.ts";

export const meta: Route.MetaFunction = () => [{ title: "Tus intereses" }];

export async function loader({ context, request }: Route.LoaderArgs) {
  const { id } = requiereMiembro(context, request);
  const db = await obtenerDb();
  const [todas, mias, nivel] = await Promise.all([etiquetas(db), elegidas(db, id), leerNivel(db, id)]);
  return { todas, mias, nivel, primera: new URL(request.url).searchParams.has("primera") };
}
export async function action({ context, request }: Route.ActionArgs) {
  const { id } = requiereMiembro(context, request);
  const f = await request.formData();
  const nivel = campo(f, "nivel");
  await responder(await obtenerDb(), id, f.getAll("tema").map(String), Object.hasOwn(NIVELES, nivel) ? (nivel as Nivel) : null);
  return redirect("/inicio");
}

const PREGUNTAS = [
  { q: "¿Con qué cocinas?", ayuda: "Marca todas las que uses. Si aún no tienes parrilla, sigue sin marcar.", tipo: "fuego" },
  { q: "¿Qué pones al fuego?", ayuda: "Marca lo que más te gusta.", tipo: "alimento" },
  { q: "¿Qué te gustaría encontrar?", ayuda: "Partiremos tu inicio con esto.", tipo: "contenido" },
  { q: "¿Cómo te describes?", ayuda: "Elige una.", tipo: "nivel" },
] as const;

export default function Intereses({ loaderData: { todas, mias, nivel, primera } }: Route.ComponentProps) {
  const [paso, setPaso] = useState(0);
  const titulo = useRef<HTMLHeadingElement>(null);
  const ir = (n: number) => { setPaso(n); requestAnimationFrame(() => titulo.current?.focus()); };
  const p = PREGUNTAS[paso]!;
  const ultima = paso === PREGUNTAS.length - 1;
  return (
    <main className="angosto">
      <div className="fila entre"><img src="/marca/isotipo.png" alt="" style={{ height: 44 }} /><Link className="enlace" to="/inicio">{primera ? "Omitir" : "Cancelar"}</Link></div>
      <div className="avance" aria-hidden="true">{PREGUNTAS.map((x, i) => <span key={x.q} className={i <= paso ? "listo" : ""} />)}</div>
      <div className="pila-c"><span className="dato">Pregunta {paso + 1} de {PREGUNTAS.length}</span><h1 ref={titulo} tabIndex={-1} style={{ outline: "none", boxShadow: "none" }}>{p.q}</h1><p className="suave">{p.ayuda}</p></div>
      <Form method="post" className="pila" style={{ flex: 1 }} onSubmit={(e) => { if (!ultima) { e.preventDefault(); ir(paso + 1); } }}>
        {PREGUNTAS.map((x, i) => (
          <fieldset key={x.q} hidden={i !== paso} aria-label={x.q}>
            <div className="dos">
              {x.tipo === "nivel"
                ? Object.entries(NIVELES).map(([k, v]) => <label className="opcion" key={k}><input type="radio" name="nivel" value={k} defaultChecked={nivel === k} /><Icono de="listo" trazo={2.8} />{v.nombre}</label>)
                : todas.filter((e) => e.tipo === x.tipo).map((e) => <label className="opcion" key={e.id}><input type="checkbox" name="tema" value={e.id} defaultChecked={mias.includes(e.id)} /><Icono de="listo" trazo={2.8} />{e.nombre}</label>)}
            </div>
          </fieldset>
        ))}
        <div className="pila-c" style={{ marginTop: "auto" }}>
          <button className="boton">{ultima ? "Ver mi inicio" : "Seguir"}</button>
          {paso > 0 && <button type="button" className="enlace" style={{ alignSelf: "center" }} onClick={() => ir(paso - 1)}>Volver a la anterior</button>}
        </div>
      </Form>
    </main>
  );
}
