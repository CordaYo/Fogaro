import { randomUUID } from "node:crypto";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { sembrarDemo } from "../db/demo/sembrar.ts";
import type { Db } from "../app/lib/db.server.ts";
import { procesarFoto } from "../app/lib/fotos.server.ts";
import { normalizar, rutaInterna } from "../app/lib/texto.ts";
import * as confianza from "../app/modulos/confianza.server.ts";
import * as contenido from "../app/modulos/contenido.server.ts";
import * as identidad from "../app/modulos/identidad.server.ts";
import * as interaccion from "../app/modulos/interaccion.server.ts";
import * as intereses from "../app/modulos/intereses.server.ts";
import { almacenMemoria, baseVacia, borrador, fotoFalsa, nueva, persona } from "./apoyo.ts";

let db: Db;
let ana: string, beto: string, caro: string, mod: string;
const M = () => ({ id: mod, moderador: true });

beforeAll(async () => {
  db = await baseVacia();
  [ana, beto, caro, mod] = [await persona(db, "ana"), await persona(db, "beto"), await persona(db, "caro"), await persona(db, "modera")];
  await db.q("insert into rol (cuenta_id, rol) values ($1, 'moderador')", [mod]);
});
afterAll(() => db?.cerrar());

const enLista = (p: contenido.Pagina, id: string) => p.lista.some((t) => t.id === id);

describe("acceso", () => {
  it("el código sirve una vez y crea la sesión", async () => {
    const correo = "nueva@ejemplo.invalid";
    const codigo = await identidad.crearCodigo(db, correo);
    const token = await identidad.entrarConCodigo(db, correo, codigo);
    expect(await identidad.leerSesion(db, token)).toMatchObject({ nickname: null, moderador: false });
    await expect(identidad.entrarConCodigo(db, correo, codigo)).rejects.toThrow("no es correcto");
    await identidad.cerrarSesion(db, token);
    expect(await identidad.leerSesion(db, token)).toBeNull();
  });
  it("se agota tras cinco intentos, aunque sean simultáneos", async () => {
    const correo = "fuerza@ejemplo.invalid";
    const codigo = await identidad.crearCodigo(db, correo);
    const malo = codigo === "000000" ? "111111" : "000000";
    await Promise.allSettled(Array.from({ length: 5 }, () => identidad.entrarConCodigo(db, correo, malo)));
    await expect(identidad.entrarConCodigo(db, correo, codigo)).rejects.toThrow("no es correcto");
  });
  it("vence, y limita cuántos se piden", async () => {
    const correo = "lento@ejemplo.invalid";
    const codigo = await identidad.crearCodigo(db, correo);
    await db.q("update codigo_acceso set vence_en = now() - interval '1 second' where correo_norm = $1", [correo]);
    await expect(identidad.entrarConCodigo(db, correo, codigo)).rejects.toThrow("venció");
    for (let i = 0; i < 4; i++) await identidad.crearCodigo(db, correo);
    await expect(identidad.crearCodigo(db, correo)).rejects.toMatchObject({ estado: 429 });
  });
  it("trata igual a Pancho, pancho y Pánchó, y rechaza reservados y menores", async () => {
    await persona(db, "Pancho");
    await expect(persona(db, "pánchó")).rejects.toThrow("ocupado");
    await expect(persona(db, "Fogaro")).rejects.toThrow("reservado");
    await expect(identidad.crearPerfil(db, ana, { nickname: "otra", bio: "", mayor: false, normas: true })).rejects.toThrow("mayores de 18");
  });
  it("solo vuelve a rutas internas", () => {
    for (const mala of ["https://otro.cl", "//otro.cl", "/\\otro.cl", "javascript:alert(1)", null]) expect(rutaInterna(mala)).toBe("/inicio");
    expect(rutaInterna("/p/1?x=2")).toBe("/p/1?x=2");
    expect(normalizar(" Ñandú ÁJÍ ")).toBe("nandu aji");
  });
});

describe("publicar", () => {
  it("una foto no pide datos de receta ni los admite", async () => {
    const id = await nueva(db, ana, { tipo: "foto", titulo: "se ignora", pasos: "se ignora", minutos: 30 }, [fotoFalsa()]);
    expect(await contenido.detalle(db, beto, id)).toMatchObject({ tipo: "foto", titulo: "", pasos: "", minutos: null });
    await expect(db.q("insert into receta (publicacion_id, pasos) values ($1, 'x')", [id])).rejects.toThrow();
    await expect(nueva(db, ana, { tipo: "foto" })).rejects.toThrow("al menos una foto");
  });
  it("una receta pide nombre y pasos; el resto es opcional", async () => {
    await expect(nueva(db, ana, { titulo: "" })).rejects.toThrow("nombre");
    await expect(nueva(db, ana, { pasos: " " })).rejects.toThrow("cómo se hace");
    await expect(nueva(db, ana, { fuego: "vacuno" })).rejects.toThrow("tipo de fuego");
    await expect(nueva(db, ana, { minutos: 0 })).rejects.toThrow("fuera de rango");
    expect(await contenido.detalle(db, ana, await nueva(db, ana))).toMatchObject({ peso: null, fuego: null, minutos: null });
  });
  it("dos envíos simultáneos con la misma clave crean una sola", async () => {
    const clave = randomUUID();
    const r = await Promise.all([1, 2, 3].map(() => contenido.publicar(db, ana, borrador(), [], clave)));
    expect(new Set(r.map((x) => x.id)).size).toBe(1);
    expect(r.filter((x) => x.nueva)).toHaveLength(1);
  });
  it("solo el autor edita o elimina, y detecta versiones viejas", async () => {
    const id = await nueva(db, ana);
    await expect(contenido.editar(db, beto, id, 1, borrador())).rejects.toMatchObject({ estado: 404 });
    await contenido.editar(db, ana, id, 1, borrador({ titulo: "Corregida" }));
    await expect(contenido.editar(db, ana, id, 1, borrador())).rejects.toMatchObject({ estado: 409 });
    await expect(contenido.eliminar(db, beto, id)).rejects.toMatchObject({ estado: 404 });
  });
  it("al eliminar desaparece de todas partes, incluida su foto", async () => {
    const foto = fotoFalsa();
    const id = await nueva(db, ana, { titulo: "Efímera" }, [foto]);
    await interaccion.guardar(db, beto, id, true);
    expect(await contenido.puedeVerFoto(db, beto, foto.id)).toBe(true);
    await contenido.eliminar(db, ana, id);
    for (const p of [await contenido.loUltimo(db, beto, null), await contenido.buscar(db, beto, "efimera", null, null), await contenido.guardadas(db, beto, null), await contenido.paraTi(db, beto, null)]) expect(enLista(p, id)).toBe(false);
    for (const q of [ana, beto, mod, null]) {
      expect(await contenido.puedeVerFoto(db, q, foto.id)).toBe(false);
      await expect(contenido.detalle(db, q, id)).rejects.toMatchObject({ estado: 404 });
    }
  });
});

describe("lectura", () => {
  it("sin sesión solo se ve lo público, también las fotos", async () => {
    const [f1, f2] = [fotoFalsa(), fotoFalsa()];
    const privada = await nueva(db, ana, {}, [f1]);
    const publica = await nueva(db, ana, { visibilidad: "publica" }, [f2]);
    const p = await contenido.loUltimo(db, null, null);
    expect([enLista(p, privada), enLista(p, publica)]).toEqual([false, true]);
    expect([await contenido.puedeVerFoto(db, null, f1.id), await contenido.puedeVerFoto(db, null, f2.id)]).toEqual([false, true]);
  });
  it("busca sin tildes y no interpreta comodines", async () => {
    const id = await nueva(db, ana, { titulo: "Ají ahumado especial" });
    expect(enLista(await contenido.buscar(db, beto, "AJI especial", null, null), id)).toBe(true);
    expect((await contenido.buscar(db, beto, "%", null, null)).lista).toHaveLength(0);
  });
  it("«Lo último» pagina sin repetir ni saltar, aunque se publique entremedio", async () => {
    for (let i = 0; i < 23; i++) await nueva(db, caro, { titulo: `Lote ${i}` });
    const total = (await db.q("select id from publicaciones_visibles($1::uuid)", [beto])).length;
    const vistas: string[] = [];
    let cursor: string | null = null;
    do {
      const p: contenido.Pagina = await contenido.loUltimo(db, beto, cursor);
      vistas.push(...p.lista.map((t) => t.id));
      if (!cursor) await nueva(db, caro, { titulo: "Entremedio" });
      cursor = p.siguiente;
    } while (cursor);
    expect(vistas).toHaveLength(total);
    expect(new Set(vistas).size).toBe(total);
  });
  it("«Para ti» conserva el orden al avanzar y no acepta la visita de otra persona", async () => {
    for (let i = 0; i < 12; i++) await nueva(db, ana, { titulo: `Fila ${i}` });
    const p1 = await contenido.paraTi(db, beto, null, true);
    const p2 = await contenido.paraTi(db, beto, p1.siguiente);
    expect(p2.lista.filter((t) => enLista(p1, t.id))).toHaveLength(0);
    expect((await contenido.paraTi(db, beto, null)).lista.map((t) => t.id)).toEqual(p1.lista.map((t) => t.id));
    const deCaro = await contenido.paraTi(db, caro, p1.siguiente);
    expect(deCaro.siguiente?.split("|")[0]).not.toBe(p1.siguiente?.split("|")[0]);
  });
});

describe("intereses", () => {
  it("cada señal suma una vez, se puede deshacer y lo propio no cuenta", async () => {
    const quien = await persona(db, "curiosa");
    const id = await nueva(db, ana, { etiquetas: ["pollo"] });
    const pollo = async (p = quien) => Math.round((await intereses.leerIntereses(db, p)).get("pollo") ?? 0) + 0;
    await interaccion.darBrasa(db, quien, id, true);
    await interaccion.darBrasa(db, quien, id, true);
    expect(await pollo()).toBe(2);
    await interaccion.darBrasa(db, quien, id, false);
    expect(await pollo()).toBe(0);
    await interaccion.darBrasa(db, ana, id, true);
    expect(await pollo(ana)).toBe(0);
  });
  it("pierden la mitad del peso en 30 días", async () => {
    const quien = await persona(db, "antigua");
    await intereses.responder(db, quien, ["gas", "no-existe"]);
    await db.q("update interes set actualizado_en = now() - interval '30 days' where perfil_id = $1", [quien]);
    expect((await intereses.leerIntereses(db, quien)).get("gas")).toBeCloseTo(1.5, 2);
  });
  it("«No me interesa» quita la publicación de «Para ti», pero no de «Lo último»", async () => {
    const quien = await persona(db, "exigente");
    const id = await nueva(db, ana);
    await interaccion.noInteresa(db, quien, id, true);
    expect(enLista(await contenido.loUltimo(db, quien, null), id)).toBe(true);
    const orden = await db.q<{ orden: { id: string }[] }>("select orden from visita_inicio where perfil_id = $1", [quien]);
    expect(orden).toHaveLength(0);
    await contenido.paraTi(db, quien, null);
    const [v] = await db.q<{ orden: { id: string }[] }>("select orden from visita_inicio where perfil_id = $1", [quien]);
    expect(v!.orden.some((x) => x.id === id)).toBe(false);
  });
});

describe("comentarios, pruebas y guardados", () => {
  it("las respuestas quedan en un solo nivel y no se duplican", async () => {
    const id = await nueva(db, ana);
    const clave = randomUUID();
    await interaccion.comentar(db, beto, id, "Uno", null, clave);
    await interaccion.comentar(db, beto, id, "Uno", null, clave);
    const uno = (await contenido.detalle(db, ana, id)).hilo[0]!;
    await interaccion.comentar(db, ana, id, "Dos", uno.id, randomUUID());
    const dos = (await contenido.detalle(db, ana, id)).hilo[1]!;
    await interaccion.comentar(db, caro, id, "Tres", dos.id, randomUUID());
    const { hilo } = await contenido.detalle(db, ana, id);
    expect(hilo.map((c) => [c.texto, c.respuestaA])).toEqual([["Uno", null], ["Dos", uno.id], ["Tres", uno.id]]);
  });
  it("no se puede responder un comentario de otra publicación", async () => {
    const [a, b] = [await nueva(db, ana), await nueva(db, ana)];
    await interaccion.comentar(db, beto, a, "Hola", null, randomUUID());
    const c = (await contenido.detalle(db, ana, a)).hilo[0]!;
    await expect(interaccion.comentar(db, beto, b, "x", c.id, randomUUID())).rejects.toMatchObject({ estado: 404 });
  });
  it("«Lo probé» es una por persona, solo en recetas ajenas", async () => {
    const id = await nueva(db, ana);
    await interaccion.probar(db, beto, id, "ajustes", "Menos fuego");
    await interaccion.probar(db, beto, id, "resulto", "");
    expect((await contenido.detalle(db, beto, id)).resultados).toEqual({ resulto: 1, ajustes: 0, no_resulto: 0 });
    await expect(interaccion.probar(db, ana, id, "resulto", "")).rejects.toThrow("tuya");
    const foto = await nueva(db, ana, { tipo: "foto" }, [fotoFalsa()]);
    await expect(interaccion.probar(db, beto, foto, "resulto", "")).rejects.toThrow("Solo las recetas");
  });
  it("nadie más ve los guardados ni recibe aviso de ellos", async () => {
    const id = await nueva(db, ana, { titulo: "Secreta" });
    await interaccion.guardar(db, beto, id, true);
    expect(enLista(await contenido.guardadas(db, beto, null), id)).toBe(true);
    expect(enLista(await contenido.guardadas(db, caro, null), id)).toBe(false);
    expect((await contenido.detalle(db, ana, id)).guardada).toBe(false);
    expect((await interaccion.actividad(db, ana)).some((a) => a.publicacionId === id)).toBe(false);
  });
  it("agrupa las brasas en un aviso y retira la que se quita", async () => {
    const id = await nueva(db, ana);
    await Promise.all([beto, caro].map((p) => interaccion.darBrasa(db, p, id, true)));
    const mios = async () => (await interaccion.actividad(db, ana)).filter((a) => a.publicacionId === id);
    expect(await mios()).toMatchObject([{ tipo: "brasa", otras: 1, nuevo: true }]);
    await interaccion.darBrasa(db, caro, id, false);
    expect(await mios()).toMatchObject([{ otras: 0 }]);
  });
});

describe("confianza", () => {
  it("un bloqueo rige en ambos sentidos y en todas las vistas", async () => {
    const [x, y] = [await persona(db, "equis"), await persona(db, "igriega")];
    const foto = fotoFalsa();
    const id = await nueva(db, x, { titulo: "Bloqueable" }, [foto]);
    const ajena = await nueva(db, ana);
    await interaccion.comentar(db, x, ajena, "Hola", null, randomUUID());
    await interaccion.guardar(db, y, id, true);
    await confianza.bloquear(db, x, y);
    for (const p of [await contenido.loUltimo(db, y, null), await contenido.buscar(db, y, "bloqueable", null, null), await contenido.guardadas(db, y, null)]) expect(enLista(p, id)).toBe(false);
    expect(await contenido.puedeVerFoto(db, y, foto.id)).toBe(false);
    expect((await contenido.detalle(db, y, ajena)).hilo).toHaveLength(0);
    await expect(contenido.detalle(db, y, id)).rejects.toMatchObject({ estado: 404 });
    await expect(contenido.perfilPublico(db, y, "equis")).rejects.toMatchObject({ estado: 404 });
    for (const accion of [() => interaccion.darBrasa(db, y, id, true), () => interaccion.comentar(db, y, id, "x", null, randomUUID()), () => interaccion.probar(db, y, id, "resulto", "")]) await expect(accion()).rejects.toMatchObject({ estado: 404 });
    await confianza.desbloquear(db, y, x); // quien fue bloqueado no puede deshacerlo
    await expect(contenido.detalle(db, y, id)).rejects.toMatchObject({ estado: 404 });
    await confianza.desbloquear(db, x, y);
    expect((await contenido.detalle(db, y, id)).id).toBe(id);
  });
  it("reportar, ocultar con motivo y restituir", async () => {
    const id = await nueva(db, ana, { titulo: "Dudosa" });
    await confianza.reportar(db, beto, id, null, "peligro");
    await confianza.reportar(db, beto, id, null, "spam");
    await confianza.reportar(db, caro, id, null, "peligro");
    expect((await confianza.casosAbiertos(db)).find((c) => c.publicacionId === id)).toMatchObject({ reportes: 2, comentarioId: null });
    await expect(confianza.decidir(db, { id: beto, moderador: false }, id, null, "ocultar", "porque sí")).rejects.toMatchObject({ estado: 403 });
    await expect(confianza.decidir(db, M(), id, null, "ocultar", "")).rejects.toThrow("motivo");
    await confianza.decidir(db, M(), id, null, "ocultar", "Consejo riesgoso");
    await expect(contenido.detalle(db, beto, id)).rejects.toMatchObject({ estado: 404 });
    expect((await contenido.detalle(db, ana, id)).estado).toBe("oculta");
    expect((await interaccion.actividad(db, ana)).find((a) => a.publicacionId === id && a.tipo === "moderacion")?.detalle).toContain("Consejo riesgoso");
    expect((await confianza.casosAbiertos(db)).some((c) => c.publicacionId === id)).toBe(false);
    expect((await confianza.casosOcultos(db)).some((c) => c.publicacionId === id)).toBe(true);
    await confianza.decidir(db, M(), id, null, "restituir", "Ya lo corrigió");
    expect((await contenido.detalle(db, beto, id)).estado).toBe("publicada");
    await expect(db.q("update decision_moderacion set motivo = 'cambiado' where publicacion_id = $1", [id])).rejects.toThrow("no se editan");
  });
  it("modera un comentario sin tocar la publicación, y nadie modera lo propio", async () => {
    const id = await nueva(db, mod);
    await interaccion.comentar(db, beto, id, "Ofensivo", null, randomUUID());
    const c = (await contenido.detalle(db, ana, id)).hilo[0]!;
    await confianza.reportar(db, ana, id, c.id, "acoso");
    await confianza.decidir(db, M(), id, c.id, "ocultar", "Insulto a otra persona");
    expect((await contenido.detalle(db, ana, id)).hilo).toHaveLength(0);
    await expect(confianza.decidir(db, M(), id, null, "desestimar", "Es mío, déjenlo")).rejects.toMatchObject({ estado: 403 });
  });
  it("lo eliminado por su autor no se puede restituir", async () => {
    const id = await nueva(db, ana);
    await confianza.decidir(db, M(), id, null, "ocultar", "Se revisa");
    await contenido.eliminar(db, ana, id);
    await confianza.decidir(db, M(), id, null, "restituir", "Intento de volver");
    await expect(contenido.detalle(db, ana, id)).rejects.toMatchObject({ estado: 404 });
  });
});

describe("fotos y demostración", () => {
  it("elimina la ubicación y rechaza lo que no es foto", async () => {
    const memoria = almacenMemoria();
    const conGps = await sharp({ create: { width: 2400, height: 1200, channels: 3, background: "#a33" } }).jpeg().withExif({ IFD3: { GPSLatitude: "33/1 27/1 0/1", GPSLatitudeRef: "S" } }).toBuffer();
    expect((await sharp(conGps).metadata()).exif).toBeDefined();
    const f = await procesarFoto(conGps, memoria);
    expect([f.ancho, f.alto]).toEqual([1600, 800]);
    expect((await sharp(memoria.datos.get(`${f.id}-g.webp`)!).metadata()).exif).toBeUndefined();
    await expect(procesarFoto(Buffer.from("<svg onload='x'/>"), memoria)).rejects.toThrow("JPG, PNG o WebP");
  });
  it("siembra una vez, y Ana y Beto reciben inicios distintos", async () => {
    const otra = await baseVacia();
    try {
      const memoria = almacenMemoria();
      await sembrarDemo(otra, memoria);
      await sembrarDemo(otra, memoria);
      const inicio = async (n: string) => (await contenido.paraTi(otra, (await otra.q<{ id: string }>("select id from perfil where nickname = $1", [n]))[0]!.id, null)).lista;
      const [a, b] = [await inicio("ana_demo"), await inicio("beto_demo")];
      expect(a[0]!.id).not.toBe(b[0]!.id);
      expect(b[0]!.titulo).toContain("Reineta");
      expect(a[0]!.porque).toMatch(/^Porque te interesa/);
    } finally {
      await otra.cerrar();
    }
  });
});
