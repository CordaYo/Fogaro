import { randomUUID } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { ErrorDeUso } from "./errores.ts";

export const MAX_FOTOS = 4;
export const MAX_BYTES = 10 * 1024 * 1024;
export type Tamano = "g" | "m";
export interface FotoLista {
  id: string;
  ancho: number;
  alto: number;
}

/** Dónde se guardan los archivos. En la beta, esta interfaz se conecta con un almacenamiento privado. */
export interface Almacen {
  guardar(nombre: string, datos: Buffer): Promise<void>;
  leer(nombre: string): Promise<Buffer | null>;
  borrar(nombre: string): Promise<void>;
}

export function almacenLocal(carpeta: string): Almacen {
  const ruta = (n: string) => {
    if (!/^[0-9a-f-]{36}-[gm]\.webp$/.test(n)) throw new Error("Nombre de foto no válido");
    return path.join(carpeta, n);
  };
  return {
    guardar: async (n, d) => {
      await mkdir(carpeta, { recursive: true });
      await writeFile(ruta(n), d);
    },
    leer: (n) => readFile(ruta(n)).catch((e: NodeJS.ErrnoException) => (e.code === "ENOENT" ? null : Promise.reject(e))),
    borrar: (n) => rm(ruta(n), { force: true }),
  };
}
export const almacen = almacenLocal(path.resolve(process.env.FOGARO_DATOS ?? ".data", "fotos"));
export const nombreFoto = (id: string, t: Tamano) => `${id}-${t}.webp`;

/** Vuelve a codificar la imagen. Así se comprueba que sea una foto y se eliminan ubicación y otros metadatos. */
export async function procesarFoto(datos: Buffer, donde: Almacen = almacen): Promise<FotoLista> {
  if (datos.length > MAX_BYTES) throw new ErrorDeUso("Cada foto puede pesar hasta 10 MB.", { campo: "fotos" });
  const id = randomUUID();
  try {
    const { format } = await sharp(datos).metadata();
    if (!["jpeg", "png", "webp"].includes(format ?? "")) throw new Error("formato");
    // .rotate() aplica la orientación del teléfono antes de descartar los metadatos.
    const base = sharp(datos, { limitInputPixels: 50_000_000 }).rotate();
    const g = await base.clone().resize(1600, 1600, { fit: "inside", withoutEnlargement: true }).webp({ quality: 80 }).toBuffer({ resolveWithObject: true });
    const m = await base.clone().resize(600, 600, { fit: "inside", withoutEnlargement: true }).webp({ quality: 74 }).toBuffer();
    await donde.guardar(nombreFoto(id, "g"), g.data);
    await donde.guardar(nombreFoto(id, "m"), m);
    return { id, ancho: g.info.width, alto: g.info.height };
  } catch (e) {
    if (e instanceof Error && "code" in e) throw e; // falla del disco, no de la foto
    throw new ErrorDeUso("No pudimos leer una de las fotos. Usa JPG, PNG o WebP.", { campo: "fotos" });
  }
}

export async function borrarFotos(ids: string[], donde: Almacen = almacen): Promise<void> {
  await Promise.all(ids.flatMap((id) => [donde.borrar(nombreFoto(id, "g")), donde.borrar(nombreFoto(id, "m"))]));
}
