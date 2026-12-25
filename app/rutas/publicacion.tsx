import { randomUUID } from "node:crypto";
import { useEffect, useRef, useState } from "react";
import { Form, Link, redirect, useFetcher } from "react-router";
import type { Route } from "./+types/publicacion";
import { Avatar, Falla, Icono, Pantalla, type Respuesta } from "../componentes/base.tsx";
import { Acciones, Banda, FotoDe, Mini, nombreDe } from "../componentes/publicaciones.tsx";
import { RESULTADOS } from "../lib/catalogos.ts";
import { obtenerDb } from "../lib/db.server.ts";
import { ErrorDeUso } from "../lib/errores.ts";
import { campo, cargar, intentar, requiereMiembro, visita } from "../lib/sesion.server.ts";
import { esId, haceCuanto } from "../lib/texto.ts";
import { bloquear } from "../modulos/confianza.server.ts";
import { type Comentario, type Detalle, detalle, eliminar, relacionadas } from "../modulos/contenido.server.ts";
import * as interaccion from "../modulos/interaccion.server.ts";

export const meta: Route.MetaFunction = ({ loaderData }) => [{ title: loaderData ? `${nombreDe(loaderData.p)}, Fogaro` : "Fogaro" }];

export async function loader({ context, params }: Route.LoaderArgs) {
  const { miembro } = visita(context);
  const quien = miembro?.nickname ? miembro.id : null;
  const db = await obtenerDb();
  const p = await cargar(() => detalle(db, quien, params.id));
  if (quien && p.estado === "publicada") await interaccion.abrir(db, quien, p.id);
  return { p, seguir: await relacionadas(db, quien, p.id), entro: !!quien, clave: randomUUID(), ahora: new Date().toISOString() };
}

export async function action({ context, request, params }: Route.ActionArgs) {
  const { id: quien } = requiereMiembro(context, request);
  const f = await request.formData();
  const db = await obtenerDb();
  const poner = f.get("poner") === "1";
  return intentar(async () => {
    switch (f.get("intencion")) {
      case "brasa": await interaccion.darBrasa(db, quien, params.id, poner); break;
      case "guardar": await interaccion.guardar(db, quien, params.id, poner); break;
      case "no_interesa": await interaccion.noInteresa(db, quien, params.id, poner); break;
      case "probar": await interaccion.probar(db, quien, params.id, campo(f, "resultado"), campo(f, "nota")); break;
      case "comentar": {
        const clave = campo(f, "clave");
        if (!esId(clave)) throw new ErrorDeUso("Vuelve a abrir esta página y prueba de nuevo.");
        await interaccion.comentar(db, quien, params.id, campo(f, "texto"), campo(f, "respuesta") || null, clave);
        return { ok: true, clave: randomUUID() };
      }
      case "borrar_comentario": await interaccion.eliminarComentario(db, quien, campo(f, "comentario")); break;
      case "bloquear": await bloquear(db, quien, campo(f, "persona")); return redirect("/inicio?nuevo=1");
      case "eliminar": await eliminar(db, quien, params.id); return redirect("/perfil");
      default: throw new ErrorDeUso("No reconocemos esa acción.", { estado: 400 });
    }
    return { ok: true };
  });
}

type Conversacion = { id: string; autor: string } | null;

export default function VerPublicacion({ loaderData: { p, seguir, entro, clave, ahora } }: Route.ComponentProps) {
  const [a, setA] = useState<Conversacion>(null);
  const activa = entro && p.estado === "publicada";
  return (
    <Pantalla nav={!activa}>
      <main>
        {p.fotos.length > 0 && <Galeria p={p} />}
        <Banda t={p} />
        <div className="cuerpo pila" style={{ paddingTop: 18 }}>
          {p.estado === "oculta" && <p className="nota" role="status">Moderación ocultó esta publicación. Solo tú la ves. El motivo está en <Link to="/actividad">tu actividad</Link>.</p>}
          <div className="fila">
            {!p.fotos.length && <Link className="icono-boton" style={{ marginLeft: -12 }} to="/inicio" aria-label="Volver"><Icono de="volver" /></Link>}
            <Avatar nombre={p.autor} />
            <div style={{ flex: 1 }}><Link to={`/u/${p.autor}`} style={{ textDecoration: "none" }}><strong>@{p.autor}</strong></Link><div className="suave chico">{haceCuanto(p.publicadaEn, new Date(ahora))}</div></div>
            {entro && <Menu p={p} />}
          </div>
          <div className="pila-c">
            <h1 className={p.titulo ? undefined : "oculto-visual"}>{nombreDe(p)}</h1>
            {p.texto && <p className={p.tipo === "receta" ? "texto-libre suave" : "texto-libre"} style={{ fontSize: p.tipo === "receta" ? 17 : 19 }}>{p.texto}</p>}
          </div>
          {activa ? <Acciones t={p} comentar="#comentarios" /> : !entro && <p className="nota">Para comentar, guardar o contar si lo probaste, <Link to={`/entrar?volver=/p/${p.id}`}>entra a Fogaro</Link>.</p>}
          {p.ingredientes && <section className="pila-c"><h2>Ingredientes</h2><p className="texto-libre">{p.ingredientes}</p></section>}
          {p.pasos && <section className="pila-c"><h2>Paso a paso</h2><ol className="pasos">{p.pasos.split("\n").filter((x) => x.trim()).map((x, i) => <li key={i}><span>{i + 1}</span>{x}</li>)}</ol></section>}
          {p.tipo === "receta" && <LoProbe p={p} puede={activa && !p.mia} />}
          <Comentarios p={p} ahora={ahora} activa={activa} responder={setA} />
          {seguir.length > 0 && <section className="pila-c" style={{ gap: 14 }}><h2>Para seguir</h2><ul className="pila-c" style={{ gap: 12 }}>{seguir.map((t) => <li key={t.id}><Mini t={t} /></li>)}</ul></section>}
        </div>
      </main>
      {activa && <Redactar id={p.id} clave={clave} a={a} soltar={() => setA(null)} />}
    </Pantalla>
  );
}

function Galeria({ p }: { p: Detalle }) {
  const [n, setN] = useState(1);
  const varias = p.fotos.length > 1;
  return (
    <div className={varias ? "galeria" : "galeria una"}>
      <Link className="volver-foto" to="/inicio" aria-label="Volver"><Icono de="volver" trazo={2.2} /></Link>
      <ul tabIndex={varias ? 0 : undefined} aria-label={varias ? "Fotos, desliza para ver más" : undefined} onScroll={(e) => setN(Math.round(e.currentTarget.scrollLeft / e.currentTarget.clientWidth) + 1)}>
        {p.fotos.map((f, i) => <li key={f.id}><FotoDe t={p} n={i} tamano="g" alt={`${nombreDe(p)}${varias ? `, foto ${i + 1} de ${p.fotos.length}` : ""}`} /></li>)}
      </ul>
      {varias && <span className="cuenta-fotos" aria-hidden="true">{n}/{p.fotos.length}</span>}
    </div>
  );
}

function Menu({ p }: { p: Detalle }) {
  return (
    <details className="menu">
      <summary className="icono-boton" aria-label="Más opciones"><Icono de="menu" trazo={3} /></summary>
      <div>
        {p.mia ? (
          <>
            <Link className="enlace" to={`/p/${p.id}/editar`}>Editar</Link>
            <Confirmar texto="Eliminar" pregunta="Dejará de verse para todos y no podrás recuperarla." si="Sí, eliminar"><input type="hidden" name="intencion" value="eliminar" /></Confirmar>
          </>
        ) : (
          <>
            <Link className="enlace" to={`/p/${p.id}/reportar`}>Reportar publicación</Link>
            <Confirmar texto={`Bloquear a @${p.autor}`} pregunta="No verán nada el uno del otro. No le avisaremos." si="Sí, bloquear"><input type="hidden" name="intencion" value="bloquear" /><input type="hidden" name="persona" value={p.autorId} /></Confirmar>
          </>
        )}
      </div>
    </details>
  );
}
function Confirmar({ texto, pregunta, si, children }: { texto: string; pregunta: string; si: string; children: React.ReactNode }) {
  return <details className="confirma"><summary className="enlace">{texto}</summary><Form method="post" className="pila-c" style={{ paddingBottom: 12 }}>{children}<p className="chico">{pregunta}</p><button className="boton menor">{si}</button></Form></details>;
}

function LoProbe({ p, puede }: { p: Detalle; puede: boolean }) {
  const f = useFetcher<Respuesta>();
  const total = p.pruebas;
  const cuentas = Object.entries(RESULTADOS).map(([k, v]) => `${v}: ${p.resultados[k as keyof typeof RESULTADOS]}`).join(" · ");
  return (
    <section className="probe" aria-labelledby="probe">
      <h2 id="probe">{puede ? "¿Lo probaste?" : "Quienes lo probaron"}</h2>
      {puede && (
        <f.Form method="post" className="pila-c" style={{ gap: 12 }}>
          <input type="hidden" name="intencion" value="probar" />
          <fieldset aria-label="Resultado"><div className="tres">{Object.entries(RESULTADOS).map(([k, v]) => <label className="chip" key={k}><input type="radio" name="resultado" value={k} required defaultChecked={p.miPrueba?.resultado === k} />{v}</label>)}</div></fieldset>
          <Campito valor={p.miPrueba?.nota} />
          <Falla de={f.data} campo="resultado" /><Falla de={f.data} campo="nota" /><Falla de={f.data} />
          <button className="boton oscuro menor" disabled={f.state !== "idle"}>{p.miPrueba ? "Actualizar mi respuesta" : "Contar cómo me fue"}</button>
          {f.state === "idle" && f.data?.ok && <p role="status">Gracias. Le sirve al próximo que lo intente.</p>}
        </f.Form>
      )}
      <p style={{ fontSize: 15 }}>{total === 0 ? (puede ? "Sé la primera persona en contarlo." : "Todavía nadie cuenta cómo le fue.") : total === 1 ? "1 persona ya contó cómo le fue." : `${total} personas ya contaron cómo les fue.`}</p>
      {total > 0 && <p className="dato" style={{ color: "inherit" }}>{cuentas}</p>}
    </section>
  );
}
const Campito = ({ valor }: { valor?: string }) => <><label className="oculto-visual" htmlFor="nota">¿Qué cambiaste?</label><input className="entrada" id="nota" name="nota" maxLength={300} defaultValue={valor} placeholder="¿Qué cambiaste? (opcional)" /></>;

function Comentarios({ p, ahora, activa, responder }: { p: Detalle; ahora: string; activa: boolean; responder: (c: Conversacion) => void }) {
  return (
    <section id="comentarios" className="pila-c" style={{ gap: 16, scrollMarginTop: 12 }}>
      <h2>{p.hilo.length === 0 ? "Comentarios" : p.hilo.length === 1 ? "1 comentario" : `${p.hilo.length} comentarios`}</h2>
      {p.hilo.length === 0 && <p className="suave">{activa ? "Parte tú la conversación." : "Todavía no hay comentarios."}</p>}
      <ul className="pila-c" style={{ gap: 14 }}>
        {p.hilo.map((c) => <UnComentario key={c.id} c={c} p={p} ahora={ahora} activa={activa} responder={responder} />)}
      </ul>
    </section>
  );
}
function UnComentario({ c, p, ahora, activa, responder }: { c: Comentario; p: Detalle; ahora: string; activa: boolean; responder: (c: Conversacion) => void }) {
  const f = useFetcher();
  return (
    <li className={c.respuestaA ? "comentario respuesta" : "comentario"}>
      <Avatar nombre={c.autor} />
      <div>
        <Link to={`/u/${c.autor}`} style={{ textDecoration: "none" }}><strong>@{c.autor}</strong></Link> <span className="suave chico">{haceCuanto(c.creadoEn, new Date(ahora))}</span>
        <p className="texto-libre">{c.texto}</p>
        {activa && (
          <div className="fila" style={{ gap: 0 }}>
            <button type="button" className="enlace" onClick={() => { responder({ id: c.id, autor: c.autor }); document.getElementById("texto")?.focus(); }}>Responder</button>
            {c.mio ? <f.Form method="post"><input type="hidden" name="intencion" value="borrar_comentario" /><input type="hidden" name="comentario" value={c.id} /><button className="enlace" disabled={f.state !== "idle"}>Eliminar</button></f.Form> : <Link className="enlace" to={`/p/${p.id}/reportar?comentario=${c.id}`}>Reportar</Link>}
          </div>
        )}
      </div>
    </li>
  );
}

function Redactar({ id, clave, a, soltar }: { id: string; clave: string; a: Conversacion; soltar: () => void }) {
  const f = useFetcher<Respuesta & { clave?: string }>();
  const form = useRef<HTMLFormElement>(null);
  const [mia, setMia] = useState(clave);
  // La clave cambia solo cuando el comentario quedó guardado. Reintentar no lo duplica.
  useEffect(() => {
    if (f.state !== "idle" || !f.data?.clave) return;
    form.current?.reset();
    setMia(f.data.clave);
    soltar();
  }, [f.state, f.data]);
  return (
    <div className="redactar">
      <f.Form method="post" action={`/p/${id}`} ref={form}>
        <input type="hidden" name="intencion" value="comentar" /><input type="hidden" name="clave" value={mia} /><input type="hidden" name="respuesta" value={a?.id ?? ""} />
        {a && <div className="fila entre chico"><span>Respondes a <strong>@{a.autor}</strong></span><button type="button" className="enlace" onClick={soltar}>Cancelar</button></div>}
        <Falla de={f.data} campo="texto" /><Falla de={f.data} />
        <div className="fila">
          <textarea className="entrada" id="texto" name="texto" rows={1} maxLength={1000} required aria-label="Tu comentario" placeholder="Escribe un comentario" />
          <button className="boton oscuro menor" style={{ minHeight: 48 }} disabled={f.state !== "idle"}>Enviar</button>
        </div>
      </f.Form>
    </div>
  );
}
