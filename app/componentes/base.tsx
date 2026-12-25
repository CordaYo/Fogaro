import type { ReactNode } from "react";
import { Link, useLocation } from "react-router";
import { MARCA } from "../lib/marca.ts";

const TRAZOS = {
  inicio: "M4 11L12 4L20 11V20H4Z",
  buscar: "M11 4A7 7 0 1 0 11 18A7 7 0 1 0 11 4ZM16.5 16.5L21 21",
  mas: "M12 5V19M5 12H19",
  campana: "M6 17V11C6 7.5 8.5 5 12 5C15.5 5 18 7.5 18 11V17ZM4 17H20M10 20H14",
  persona: "M12 4A4 4 0 1 0 12 12A4 4 0 1 0 12 4ZM4.5 20C5.5 16.5 8.5 15 12 15C15.5 15 18.5 16.5 19.5 20",
  marcador: "M6 4H18V20L12 15.5L6 20Z",
  volver: "M15 5L8 12L15 19",
  listo: "M5 12.5L10 17.5L19 7",
  brasa: "M12 3C13 8 18 9 18 14.5C18 18 15.5 20.5 12 20.5C8.5 20.5 6 18 6 14.5C6 12 7.5 10.5 8.5 9",
  comentario: "M4 5H20V16H11L7 20V16H4Z",
  menu: "M5 12H5.01M12 12H12.01M19 12H19.01",
  cerrar: "M6 6L18 18M18 6L6 18",
} as const;

export function Icono({ de, lado = 22, trazo = 1.9 }: { de: keyof typeof TRAZOS; lado?: number; trazo?: number }) {
  return (
    <svg width={lado} height={lado} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={trazo} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flex: "none" }}>
      <path d={TRAZOS[de]} />
    </svg>
  );
}

/** El nombre va siempre en una sola pieza y «Club», subordinado. */
export function Marca({ grande = false }: { grande?: boolean }) {
  return (
    <Link to="/" className={grande ? "marca grande" : "marca"}>
      <img src="/marca/isotipo.png" alt="" />
      <span><b>{MARCA.nombre}</b><small>{MARCA.extension.toUpperCase()}</small></span>
    </Link>
  );
}

export const Avatar = ({ nombre, grande = false }: { nombre: string; grande?: boolean }) => <span className={grande ? "avatar grande" : "avatar"} aria-hidden="true">{nombre[0]}</span>;

const DESTINOS = [
  ["/inicio", "Inicio", "inicio"],
  ["/buscar", "Buscar", "buscar"],
  ["/publicar", "Publicar", "mas"],
  ["/perfil", "Perfil", "persona"],
] as const;

export function Pantalla({ children, titulo, volver, derecha, nav = true }: { children: ReactNode; titulo?: string; volver?: string; derecha?: ReactNode; nav?: boolean }) {
  const { pathname } = useLocation();
  return (
    <div className="app">
      {titulo && (
        <header className={volver ? "barra con-volver" : "barra"}>
          {volver && <Link className="icono-boton" to={volver} aria-label="Volver"><Icono de="volver" /></Link>}
          <h1 style={{ flex: 1, font: "inherit" }}>{titulo}</h1>
          {derecha}
        </header>
      )}
      {children}
      {nav && (
        <nav className="nav" aria-label="Principal">
          {DESTINOS.map(([a, texto, icono]) => (
            <Link key={a} to={a} aria-current={pathname === a ? "page" : undefined}>
              <Icono de={icono} lado={23} trazo={pathname === a ? 2.3 : 1.8} />
              {texto}
            </Link>
          ))}
        </nav>
      )}
    </div>
  );
}

export interface Respuesta {
  ok?: boolean;
  error?: string;
  campo?: string;
}

/** Mensaje de error de un formulario, anunciado a los lectores de pantalla. */
export function Falla({ de, campo }: { de?: Respuesta | null; campo?: string }) {
  const toca = de?.error && (campo === undefined ? !de.campo : de.campo === campo);
  return toca ? <p className="error" role="alert" id={campo && `error-${campo}`}>{de.error}</p> : null;
}

type Entrada = { nombre: string; etiqueta: string; ayuda?: string; de?: Respuesta | null; filas?: number } & Omit<React.ComponentProps<"input">, "name" | "id">;
export function Campo({ nombre, etiqueta, ayuda, de, filas, className, ...resto }: Entrada) {
  const malo = de?.campo === nombre;
  const comunes = { id: nombre, name: nombre, "aria-invalid": malo || undefined, "aria-describedby": malo ? `error-${nombre}` : undefined, className: `entrada ${className ?? ""}` };
  return (
    <div className="campo">
      <label htmlFor={nombre}>{etiqueta}{ayuda && <small> {ayuda}</small>}</label>
      {filas ? <textarea {...comunes} rows={filas} maxLength={resto.maxLength} defaultValue={resto.defaultValue} placeholder={resto.placeholder} /> : <input type="text" {...comunes} {...resto} />}
      <Falla de={de} campo={nombre} />
    </div>
  );
}
