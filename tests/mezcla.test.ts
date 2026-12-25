import { describe, expect, it } from "vitest";
import { type Candidata, mezclar } from "../app/modulos/mezcla.ts";

const c = (id: number, etiquetas: string[], autor = id): Candidata => ({ id: String(id).padStart(3, "0"), autorId: `a${autor}`, etiquetas, publicada: 1000 - id });

describe("mezclar", () => {
  it("de las primeras diez, seis son afines, dos por descubrir y dos nuevas", () => {
    // Dos temas afines que se alternan, y dos que la persona no conoce.
    const lista = [...Array(20)].map((_, i) => c(i, ["otro"])).concat([...Array(20)].map((_, i) => c(i + 20, [i % 2 ? "carbon" : "vacuno"])), [...Array(10)].map((_, i) => c(i + 50, ["pescados"])));
    const r = mezclar(lista, new Map([["carbon", 3], ["vacuno", 2.9]])).slice(0, 10);
    const n = (o: string) => r.filter((p) => p.origen === o).length;
    expect([n("afin"), n("descubrir"), n("nuevo")]).toEqual([6, 2, 2]);
  });
  it("incluye todo una sola vez, también sin intereses", () => {
    const lista = [...Array(33)].map((_, i) => c(i, i % 2 ? ["gas"] : []));
    for (const m of [new Map(), new Map([["gas", 5]]), new Map([["gas", -4]])]) {
      const r = mezclar(lista, m);
      expect(new Set(r.map((p) => p.id)).size).toBe(33);
    }
  });
  it("no pone tres seguidas del mismo autor si hay otra opción", () => {
    const lista = [...Array(12)].map((_, i) => c(i, ["carbon"], 1)).concat([...Array(8)].map((_, i) => c(i + 30, ["gas"], i + 30)));
    const autor = new Map(lista.map((x) => [x.id, x.autorId]));
    const r = mezclar(lista, new Map([["carbon", 9]])).slice(0, 12).map((p) => autor.get(p.id));
    expect(r.some((a, i) => i > 1 && a === r[i - 1] && a === r[i - 2])).toBe(false);
  });
  it("no ofrece como descubrimiento un tema rechazado", () => {
    const r = mezclar([c(1, ["gas"]), c(2, ["pollo"]), c(3, ["carbon"])], new Map([["gas", -4], ["carbon", 3]]));
    expect(r.find((p) => p.id === "001")?.origen).toBe("nuevo");
  });
  it("llenar de etiquetas no gana a una publicación enfocada", () => {
    const r = mezclar([c(1, ["carbon", "a", "b", "c", "d"]), c(2, ["carbon"])], new Map([["carbon", 3]]));
    expect(r[0]!.id).toBe("002");
  });
});
