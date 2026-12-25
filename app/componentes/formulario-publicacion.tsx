import { type ChangeEvent, useEffect, useRef, useState } from "react";
import type { Borrador } from "../modulos/contenido.server.ts";
import type { Etiqueta } from "../modulos/intereses.server.ts";
import { Campo, Falla, Icono, type Respuesta } from "./base.tsx";

const MAX = 4;

/** Elige hasta cuatro fotos, de una vez o de a poco, y muestra cómo se ven antes de publicar. */
export function ElegirFotos({ de, obligatoria }: { de?: Respuesta | null; obligatoria: boolean }) {
  const entrada = useRef<HTMLInputElement>(null);
  const [fotos, setFotos] = useState<{ archivo: File; url: string }[]>([]);
  const [aviso, setAviso] = useState("");
  // El error del servidor deja de mostrarse apenas la persona cambia las fotos.
  const [resuelto, setResuelto] = useState<Respuesta | null>();
  const urls = useRef(new Set<string>());
  useEffect(() => { const u = urls.current; return () => u.forEach((x) => URL.revokeObjectURL(x)); }, []);

  const poner = (lista: typeof fotos) => {
    const t = new DataTransfer();
    for (const f of lista) t.items.add(f.archivo);
    if (entrada.current) entrada.current.files = t.files;
    setFotos(lista);
    setResuelto(de);
  };
  const agregar = (e: ChangeEvent<HTMLInputElement>) => {
    const nuevas = [...(e.target.files ?? [])];
    const buenas = nuevas.filter((a) => a.size <= 10 * 1024 * 1024);
    const caben = buenas.slice(0, MAX - fotos.length);
    setAviso(buenas.length < nuevas.length ? "Cada foto puede pesar hasta 10 MB." : caben.length < buenas.length ? "Puedes subir hasta 4 fotos." : "");
    poner([...fotos, ...caben.map((archivo) => { const url = URL.createObjectURL(archivo); urls.current.add(url); return { archivo, url }; })]);
  };
  const lleno = fotos.length >= MAX;
  return (
    <div className="pila-c">
      <span className="etiqueta-campo">Fotos <small>{obligatoria ? "(hasta 4)" : "(opcional, hasta 4)"}</small></span>
      <div className="miniaturas">
        {fotos.map((f, i) => (
          <span className="miniatura" key={f.url}>
            <img src={f.url} alt={`Foto ${i + 1}`} />
            <button type="button" aria-label={`Quitar foto ${i + 1}`} onClick={() => poner(fotos.filter((x) => x !== f))}><span><Icono de="cerrar" lado={14} trazo={2.6} /></span></button>
          </span>
        ))}
        <label className={fotos.length ? "agregar-foto" : "agregar-foto sola"} hidden={lleno}>
          <Icono de="mas" />{fotos.length ? "Otra foto" : "Elegir foto"}
          <input ref={entrada} type="file" name="fotos" accept="image/jpeg,image/png,image/webp" multiple onChange={agregar} />
        </label>
      </div>
      {aviso && <p className="error" role="alert">{aviso}</p>}
      {de !== resuelto && <Falla de={de} campo="fotos" />}
    </div>
  );
}

const coma = (n: number | null | undefined, por = 1) => (n ? String(n / por).replace(".", ",") : "");

export function CamposPublicacion({ tipo, etiquetas, valor, de }: { tipo: Borrador["tipo"]; etiquetas: Etiqueta[]; valor?: Partial<Borrador>; de?: Respuesta | null }) {
  const receta = tipo === "receta";
  // En una receta, el fuego tiene su propio campo. «Recetas» y «Asados de otros» se asignan solos.
  const temas = etiquetas.filter((e) => !["recetas", "asados"].includes(e.id) && !(receta && e.tipo === "fuego"));
  return (
    <>
      {receta && <Campo nombre="titulo" etiqueta="Nombre de la receta" de={de} maxLength={90} defaultValue={valor?.titulo} />}
      {receta && <Campo nombre="pasos" etiqueta="Paso a paso" ayuda="(una línea por paso)" de={de} filas={5} maxLength={4000} defaultValue={valor?.pasos} />}
      <Campo nombre="texto" etiqueta={receta ? "¿Qué harías distinto?" : "Cuenta algo"} ayuda="(opcional)" de={de} filas={2} maxLength={1500} defaultValue={valor?.texto} />
      {receta && (
        <fieldset className="pila-c" style={{ gap: 12 }}>
          <legend className="etiqueta-campo" style={{ marginBottom: 10 }}>Detalles <small>(opcional)</small></legend>
          <div className="dos">
            <Campo nombre="peso" etiqueta="Peso, en kilos" de={de} className="mono" inputMode="decimal" placeholder="1,1" defaultValue={coma(valor?.pesoG, 1000)} />
            <div className="campo">
              <label htmlFor="fuego">Fuego</label>
              <select className="entrada" id="fuego" name="fuego" defaultValue={valor?.fuego ?? ""}>
                <option value="">Sin indicar</option>
                {etiquetas.filter((e) => e.tipo === "fuego").map((e) => <option key={e.id} value={e.id}>{e.nombre}</option>)}
              </select>
              <Falla de={de} campo="fuego" />
            </div>
            <Campo nombre="minutos" etiqueta="Tiempo, en minutos" de={de} className="mono" inputMode="numeric" placeholder="28" defaultValue={coma(valor?.minutos)} />
            <Campo nombre="reposo" etiqueta="Reposo, en minutos" de={de} className="mono" inputMode="numeric" placeholder="8" defaultValue={coma(valor?.reposo)} />
          </div>
          <Campo nombre="ingredientes" etiqueta="Ingredientes" ayuda="(uno por línea)" de={de} filas={3} maxLength={2000} defaultValue={valor?.ingredientes} />
        </fieldset>
      )}
      <fieldset>
        <legend className="etiqueta-campo" style={{ marginBottom: 9 }}>¿Qué se ve? <small>(opcional, ayuda a que la vean)</small></legend>
        <div className="chips">
          {temas.map((e) => <label className="chip" key={e.id}><input type="checkbox" name="tema" value={e.id} defaultChecked={valor?.etiquetas?.includes(e.id)} />{e.nombre}</label>)}
        </div>
      </fieldset>
      <label className="casilla"><input type="checkbox" name="publica" value="1" defaultChecked={valor?.visibilidad === "publica"} /><span>También pueden verla personas sin cuenta.</span></label>
    </>
  );
}
