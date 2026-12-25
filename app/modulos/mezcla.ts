// Orden de «Para ti». Función pura: recibe datos y no toca la base, para poder probarla.

export interface Candidata {
  id: string;
  autorId: string;
  etiquetas: string[];
  /** Milisegundos. */
  publicada: number;
}
export type Origen = "afin" | "descubrir" | "nuevo";
export interface Puesto {
  id: string;
  origen: Origen;
  /** Etiqueta que explica por qué aparece. */
  porque?: string;
}

/** De cada diez: seis afines, dos por descubrir y dos de lo más nuevo. */
export const PATRON: Origen[] = ["afin", "afin", "nuevo", "afin", "descubrir", "afin", "afin", "nuevo", "afin", "descubrir"];
const MAX_SEGUIDAS = 2;

export function mezclar(candidatas: Candidata[], intereses: ReadonlyMap<string, number>): Puesto[] {
  const conPuntaje = candidatas.map((c) => {
    let mejor: string | undefined;
    let suma = 0;
    for (const e of c.etiquetas) {
      const p = intereses.get(e) ?? 0;
      suma += p;
      if (p > 0 && p > (mejor ? (intereses.get(mejor) ?? 0) : 0)) mejor = e;
    }
    // Se promedia en parte para que llenar una publicación de etiquetas no dé ventaja.
    return { ...c, mejor, puntaje: c.etiquetas.length ? suma / Math.sqrt(c.etiquetas.length) : 0, nueva: c.etiquetas.some((e) => !intereses.has(e)) };
  });
  type Item = (typeof conPuntaje)[number];
  const porFecha = (a: Item, b: Item) => b.publicada - a.publicada || (a.id < b.id ? 1 : -1);

  const filas: Record<Origen, Item[]> = {
    afin: conPuntaje.filter((c) => c.puntaje > 0).sort((a, b) => b.puntaje - a.puntaje || porFecha(a, b)),
    // Temas que la persona no ha elegido ni usado; nunca los que rechazó.
    descubrir: conPuntaje.filter((c) => c.nueva && c.puntaje >= 0).sort((a, b) => a.puntaje - b.puntaje || porFecha(a, b)),
    nuevo: [...conPuntaje].sort(porFecha),
  };
  const usadas = new Set<string>();
  const salida: Puesto[] = [];
  const colocadas: Item[] = [];

  const repite = (c: Item) => {
    const previas = colocadas.slice(-MAX_SEGUIDAS);
    if (previas.length < MAX_SEGUIDAS) return false;
    return previas.every((p) => p.autorId === c.autorId) || (c.mejor !== undefined && previas.every((p) => p.mejor === c.mejor));
  };
  while (salida.length < candidatas.length) {
    const quiere = PATRON[salida.length % PATRON.length]!;
    const orden: Origen[] = [quiere, ...(["afin", "descubrir", "nuevo"] as const).filter((o) => o !== quiere)];
    let elegida: Item | undefined;
    let origen: Origen = quiere;
    // Primero sin repetir autor ni tema; si no queda otra opción, se acepta la repetición.
    for (const permite of [false, true]) {
      for (const o of orden) {
        elegida = filas[o].find((c) => !usadas.has(c.id) && (permite || !repite(c)));
        if (elegida) {
          origen = o;
          break;
        }
      }
      if (elegida) break;
    }
    if (!elegida) break;
    usadas.add(elegida.id);
    colocadas.push(elegida);
    salida.push({ id: elegida.id, origen, porque: origen === "afin" ? elegida.mejor : undefined });
  }
  return salida;
}
