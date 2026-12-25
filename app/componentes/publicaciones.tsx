import { type FormEvent, useEffect, useState } from "react";
import { Link, useFetcher } from "react-router";
import { duracion, peso } from "../lib/texto.ts";
import type { Pagina, Tarjeta } from "../modulos/contenido.server.ts";
import { Icono, type Respuesta } from "./base.tsx";

export const nombreDe = (t: Pick<Tarjeta, "titulo" | "autor">) => t.titulo || `Foto de @${t.autor}`;
const contar = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

export function FotoDe({ t, n = 0, tamano = "m", alt = "" }: { t: Tarjeta; n?: number; tamano?: "m" | "g"; alt?: string }) {
  const f = t.fotos[n];
  return f ? <img className="foto" src={`/foto/${f.id}/${tamano}`} width={f.ancho} height={f.alto} alt={alt} loading={n ? "lazy" : undefined} /> : null;
}

export function Banda({ t }: { t: Pick<Tarjeta, "peso" | "fuego" | "minutos" | "reposo"> }) {
  const datos = [["Peso", t.peso && peso(t.peso)], ["Fuego", t.fuego], ["Tiempo", t.minutos && duracion(t.minutos)], ["Reposo", t.reposo && duracion(t.reposo)]].filter((d) => d[1]);
  return datos.length ? <dl className="banda">{datos.map(([a, b]) => <div key={a}><dt>{a}</dt><dd>{b}</dd></div>)}</dl> : null;
}

/** Marca que cambia al tocarla y vuelve atrás si el servidor la rechaza. */
function useMarca(id: string, intencion: string, inicial: boolean) {
  const f = useFetcher<Respuesta>();
  const [puesta, setPuesta] = useState(inicial);
  useEffect(() => setPuesta(inicial), [inicial]);
  useEffect(() => {
    if (f.state === "idle" && f.data?.error) setPuesta((v) => !v);
  }, [f.state, f.data]);
  const alternar = (e: FormEvent<HTMLFormElement>) => {
    if (f.state !== "idle") return e.preventDefault();
    setPuesta(!puesta);
  };
  const campos = (
    <>
      <input type="hidden" name="intencion" value={intencion} />
      <input type="hidden" name="poner" value={puesta ? "0" : "1"} />
    </>
  );
  return { puesta, Formulario: f.Form, props: { method: "post" as const, action: `/p/${id}`, onSubmit: alternar }, campos, error: f.data?.error };
}

export function Acciones({ t, comentar = `/p/${t.id}#comentarios` }: { t: Tarjeta; comentar?: string }) {
  const brasa = useMarca(t.id, "brasa", t.miBrasa);
  const guardar = useMarca(t.id, "guardar", t.guardada);
  const n = t.brasas + (brasa.puesta ? 1 : 0) - (t.miBrasa ? 1 : 0);
  return (
    <div className="acciones">
      <brasa.Formulario {...brasa.props}>
        {brasa.campos}
        <button className="accion brasa" aria-pressed={brasa.puesta} aria-label={`Dar una brasa, ${contar(n, "brasa", "brasas")}`}><Icono de="brasa" lado={21} trazo={2.2} />{n ? contar(n, "brasa", "brasas") : "Dar una brasa"}</button>
      </brasa.Formulario>
      <Link className="accion" to={comentar}><Icono de="comentario" lado={20} />Comentar</Link>
      <guardar.Formulario {...guardar.props}>
        {guardar.campos}
        <button className="accion guardar" aria-pressed={guardar.puesta} aria-label="Guardar"><Icono de="marcador" lado={20} /></button>
      </guardar.Formulario>
    </div>
  );
}

function Publicacion({ t }: { t: Tarjeta }) {
  const rechazo = useMarca(t.id, "no_interesa", false);
  if (rechazo.puesta)
    return (
      <rechazo.Formulario {...rechazo.props} className="nota fila entre" style={{ margin: "0 20px" }}>
        {rechazo.campos}
        <span role="status">Te mostraremos menos de esto.</span>
        <button className="enlace">Deshacer</button>
      </rechazo.Formulario>
    );
  const url = `/p/${t.id}`;
  return (
    <article className={t.tipo === "foto" ? "tarjeta solo-foto" : "tarjeta"}>
      <Link to={url}>
        <FotoDe t={t} tamano="g" alt={t.tipo === "receta" ? t.titulo : `Foto de @${t.autor}`} />
        <Banda t={{ ...t, reposo: null }} />
        <span className="titulo">
          <span className="dato">{t.tipo === "receta" ? "Receta" : "Foto"} de @{t.autor}</span>
          {(t.titulo || t.texto) && <h2 className="recorte">{t.titulo || t.texto}</h2>}
        </span>
      </Link>
      <div style={{ padding: "12px 20px 0" }}><Acciones t={t} /></div>
      {t.comentario && (
        <Link className="adelanto" to={`${url}#comentarios`}>
          <span className="recorte"><strong>@{t.comentario.autor}</strong> {t.comentario.texto}</span>
          <span className="suave chico"><strong>{t.comentarios === 1 ? "Ver el comentario" : `Ver los ${t.comentarios} comentarios`}</strong></span>
        </Link>
      )}
      {t.porque && (
        <div className="pie">
          <span>{t.porque}</span>
          <rechazo.Formulario {...rechazo.props}>{rechazo.campos}<button className="enlace">No me interesa</button></rechazo.Formulario>
        </div>
      )}
    </article>
  );
}

/** Junta las páginas que se van pidiendo con «Ver más». `base` es la dirección de la lista, con sus filtros. */
function usePaginas(inicial: Pagina, base: string) {
  const f = useFetcher<{ pagina: Pagina }>();
  const [p, setP] = useState(inicial);
  useEffect(() => setP(inicial), [inicial]);
  useEffect(() => {
    const nueva = f.data?.pagina;
    if (nueva) setP((antes) => ({ lista: [...antes.lista, ...nueva.lista.filter((t) => !antes.lista.some((x) => x.id === t.id))], siguiente: nueva.siguiente }));
  }, [f.data]);
  const ruta = p.siguiente && `${base}${base.includes("?") ? "&" : "?"}cursor=${encodeURIComponent(p.siguiente)}`;
  const mas = ruta && (
    <p className="cuerpo" style={{ paddingTop: 24 }}>
      <Link className="boton linea" style={{ width: "100%" }} to={ruta} onClick={(e) => { e.preventDefault(); if (f.state === "idle") f.load(ruta); }}>{f.state === "idle" ? "Ver más" : "Cargando…"}</Link>
    </p>
  );
  return { lista: p.lista, mas };
}

export function Lista({ pagina, base }: { pagina: Pagina; base: string }) {
  const { lista, mas } = usePaginas(pagina, base);
  return <><div className="lista">{lista.map((t) => <Publicacion key={t.id} t={t} />)}</div>{mas}</>;
}

const SinFoto = ({ children }: { children?: React.ReactNode }) => <span className="sin-foto">{children ?? <Icono de="brasa" lado={30} />}</span>;
const resumen = (t: Tarjeta) => [t.tipo === "receta" ? "Receta" : "Foto", t.minutos && duracion(t.minutos)].filter(Boolean).join(", ");

export function Losas({ pagina, base }: { pagina: Pagina; base: string }) {
  const { lista, mas } = usePaginas(pagina, base);
  return (
    <>
      <div className="losas cuerpo">
        {lista.map((t) => (
          <Link key={t.id} className="losa" to={`/p/${t.id}`}>
            {t.fotos.length ? <FotoDe t={t} /> : <SinFoto />}
            <b className="recorte">{t.titulo || t.texto || nombreDe(t)}</b>
            <span className="dato">{resumen(t)}</span>
          </Link>
        ))}
      </div>
      {mas}
    </>
  );
}

export function Cuadros({ pagina, base }: { pagina: Pagina; base: string }) {
  const { lista, mas } = usePaginas(pagina, base);
  return (
    <>
      <div className="cuadros">{lista.map((t) => <Link key={t.id} to={`/p/${t.id}`}>{t.fotos.length ? <FotoDe t={t} alt={nombreDe(t)} /> : <SinFoto>{t.titulo}</SinFoto>}</Link>)}</div>
      {mas}
    </>
  );
}

export const Mini = ({ t }: { t: Tarjeta }) => (
  <Link className="mini" to={`/p/${t.id}`}>
    {t.fotos.length ? <FotoDe t={t} /> : <SinFoto />}
    <span className="pila-c" style={{ gap: 3 }}><span className="dato">{resumen(t)}</span><h3 className="recorte">{t.titulo || t.texto || nombreDe(t)}</h3></span>
  </Link>
);
