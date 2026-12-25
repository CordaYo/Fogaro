/** Minúsculas y sin tildes. Sirve para nicknames y búsqueda. */
export const normalizar = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const esId = (v: unknown): v is string => typeof v === "string" && UUID.test(v);

export function haceCuanto(fecha: Date | string, ahora = new Date()): string {
  const f = new Date(fecha);
  const min = Math.floor((ahora.getTime() - f.getTime()) / 60_000);
  if (min < 1) return "ahora";
  if (min < 60) return `hace ${min} min`;
  if (min < 24 * 60) return `hace ${Math.floor(min / 60)} h`;
  if (min < 7 * 24 * 60) {
    const d = Math.floor(min / 1440);
    return d === 1 ? "ayer" : `hace ${d} días`;
  }
  return new Intl.DateTimeFormat("es-CL", { day: "numeric", month: "long", timeZone: "America/Santiago" }).format(f);
}

export function duracion(min: number): string {
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  return min % 60 ? `${h} h ${min % 60} min` : `${h} h`;
}
export const peso = (g: number) => (g < 1000 ? `${g} g` : `${(g / 1000).toLocaleString("es-CL", { maximumFractionDigits: 2 })} kg`);

/** Solo rutas internas, para no redirigir a otros sitios después de entrar. */
export function rutaInterna(v: unknown, porDefecto = "/inicio"): string {
  return typeof v === "string" && /^\/(?![/\\])[^\\\s]*$/.test(v) ? v : porDefecto;
}
