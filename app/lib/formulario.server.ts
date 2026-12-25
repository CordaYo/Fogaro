import type { Borrador } from "../modulos/contenido.server.ts";
import { ErrorDeUso } from "./errores.ts";
import { MAX_BYTES, MAX_FOTOS } from "./fotos.server.ts";
import { campo } from "./sesion.server.ts";

/** Lee números escritos a la chilena: «1.200» son mil doscientos y «1,2» es uno coma dos. */
function numero(f: FormData, nombre: string, factor = 1): number | null {
  const t = campo(f, nombre).trim();
  if (!t) return null;
  const n = Number(t.replace(/\.(?=\d{3}(\D|$))/g, "").replace(",", "."));
  if (!Number.isFinite(n)) throw new ErrorDeUso("Escribe solo el número.", { campo: nombre });
  return Math.round(n * factor);
}

export function leerBorrador(f: FormData, tipo: Borrador["tipo"]): Borrador {
  const base = { tipo, texto: campo(f, "texto"), visibilidad: f.get("publica") ? "publica" : "comunidad", etiquetas: f.getAll("tema").map(String) } as const;
  if (tipo === "foto") return { ...base, titulo: "", pasos: "", ingredientes: "", pesoG: null, fuego: null, minutos: null, reposo: null };
  return {
    ...base,
    titulo: campo(f, "titulo"),
    pasos: campo(f, "pasos"),
    ingredientes: campo(f, "ingredientes"),
    pesoG: numero(f, "peso", 1000),
    fuego: campo(f, "fuego") || null,
    minutos: numero(f, "minutos"),
    reposo: numero(f, "reposo"),
  };
}

/** Revisa el tamaño declarado antes de leer el envío completo en memoria. */
export async function leerEnvio(request: Request): Promise<FormData> {
  const largo = Number(request.headers.get("Content-Length"));
  if (!largo) throw new ErrorDeUso("No pudimos leer el envío. Prueba de nuevo.", { estado: 411 });
  if (largo > MAX_FOTOS * MAX_BYTES + 100_000) throw new ErrorDeUso("Las fotos pesan demasiado. Cada una puede pesar hasta 10 MB.", { campo: "fotos", estado: 413 });
  return request.formData();
}
