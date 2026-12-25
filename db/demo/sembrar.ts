import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import type { Db } from "../../app/lib/db.server.ts";
import { type Almacen, almacen, procesarFoto } from "../../app/lib/fotos.server.ts";
import { type Borrador, publicar } from "../../app/modulos/contenido.server.ts";
import { crearPerfil } from "../../app/modulos/identidad.server.ts";
import { comentar, darBrasa, probar } from "../../app/modulos/interaccion.server.ts";
import { responder } from "../../app/modulos/intereses.server.ts";

// Personas, recetas y tiempos FICTICIOS. No usar datos reales en este archivo.
export const PERSONAS = [
  { nick: "ana_demo", bio: "Aprendiendo con carbón.", intereses: ["carbon", "vacuno", "tutoriales"] },
  { nick: "beto_demo", bio: "Gas entre semana, pescado siempre.", intereses: ["gas", "pescados", "recetas"] },
  { nick: "caro_demo", bio: "Anfitriona de domingo.", intereses: ["lena", "cordero", "asados"] },
  { nick: "mod_demo", bio: "Moderación de prueba.", intereses: [] },
  { nick: "marcela_brasas", bio: "Fuego lento y paciencia.", intereses: ["carbon"] },
  { nick: "gonza_sur", bio: "Parrilla chica, asados grandes.", intereses: ["lena"] },
  { nick: "nico_parrilla", bio: "Pescados y verduras.", intereses: ["pescados"] },
  { nick: "coni_brasas", bio: "Pregunto harto.", intereses: ["pollo"] },
] as const;
export const correoDemo = (nick: string) => `${nick}@ejemplo.invalid`;

type Entrada = Partial<Borrador> & { de: string; foto?: string; horas: number };
const PUBLICACIONES: Entrada[] = [
  { de: "marcela_brasas", horas: 5, foto: "tabla", tipo: "receta", titulo: "Lomo vetado con sal gruesa y romero", texto: "La clave fue no moverlo. La próxima vez lo saco dos minutos antes.", pasos: "Sácalo del refrigerador antes de prender el fuego.\nSella 4 minutos por lado sobre la brasa viva.\nTermina 20 minutos lejos del fuego directo.\nDeja reposar y agrega sal gruesa y pimienta.", ingredientes: "1 lomo vetado con hueso\nSal gruesa\nPimienta\nRomero", pesoG: 1100, fuego: "carbon", minutos: 28, reposo: 8, etiquetas: ["vacuno"], visibilidad: "publica" },
  { de: "gonza_sur", horas: 8, foto: "brasas", tipo: "foto", texto: "Así parte un buen domingo.", etiquetas: ["carbon"], visibilidad: "publica" },
  { de: "coni_brasas", horas: 3, foto: "sal", tipo: "foto", texto: "¿Ustedes le ponen sal antes o después?", etiquetas: ["vacuno"] },
  { de: "gonza_sur", horas: 30, foto: "brasas", tipo: "receta", titulo: "Cómo saber si la brasa está lista", texto: "Aprendí a esperar después de quemar varios asados.", pasos: "Prende el carbón y no lo muevas.\nEspera a que se cubra de ceniza blanca.\nReparte las brasas con más cantidad a un lado.", fuego: "carbon", minutos: 40, etiquetas: ["tutoriales"], visibilidad: "publica" },
  { de: "marcela_brasas", horas: 52, foto: "cuchillo", tipo: "receta", titulo: "Cortar siempre contra la fibra", pasos: "Deja reposar la carne.\nMira hacia dónde van las fibras.\nCorta en perpendicular, en tajadas parejas.", minutos: 5, etiquetas: ["tutoriales", "vacuno"] },
  { de: "gonza_sur", horas: 26, foto: "parrilla", tipo: "foto", texto: "Probando el fierro acanalado. Marca más y chorrea menos.", etiquetas: ["parrillas", "carbon", "vacuno"] },
  { de: "nico_parrilla", horas: 12, tipo: "receta", titulo: "Reineta a la parrilla con limón", texto: "Se pega menos si no la mueves.", pasos: "Aceita la parrilla y el pescado.\nPon la piel hacia abajo y no la toques.\nDala vuelta una sola vez.", pesoG: 900, fuego: "gas", minutos: 14, etiquetas: ["pescados"] },
  { de: "nico_parrilla", horas: 60, tipo: "receta", titulo: "Berenjenas enteras a la brasa", pasos: "Pincha las berenjenas.\nPonlas directo sobre la brasa y gíralas.\nAbre, saca la pulpa y agrega aceite de oliva.", fuego: "carbon", minutos: 25, etiquetas: ["verduras"] },
  { de: "coni_brasas", horas: 70, tipo: "receta", titulo: "Pollo entero que no quedó seco", texto: "Me costó tres intentos.", pasos: "Ábrelo por la espalda.\nCocina con la piel hacia arriba y a fuego medio.\nDóralo al final.", pesoG: 2100, fuego: "carbon", minutos: 75, reposo: 10, etiquetas: ["pollo"] },
  { de: "caro_demo", horas: 80, tipo: "receta", titulo: "Paletilla de cordero con leña", texto: "Partí tarde. La próxima prendo el fuego una hora antes.", pasos: "Prende la leña con tiempo.\nCocina lejos de la llama.\nPincela con salmuera cada media hora.", pesoG: 2400, fuego: "lena", minutos: 240, reposo: 15, etiquetas: ["cordero"] },
  { de: "marcela_brasas", horas: 95, tipo: "receta", titulo: "Costillar de cerdo en ahumador", pasos: "Aliña la noche anterior.\nAhúma a fuego bajo.\nEnvuelve en la última parte.", pesoG: 1800, fuego: "ahumador", minutos: 300, reposo: 20, etiquetas: ["cerdo"] },
  { de: "gonza_sur", horas: 110, tipo: "receta", titulo: "Pebre para acompañar", pasos: "Pica cilantro, cebolla, tomate y ají.\nMezcla con aceite, vinagre y sal.\nDeja reposar antes de servir.", minutos: 15, etiquetas: ["verduras"] },
];

/** Carga los datos ficticios una sola vez. */
export async function sembrarDemo(db: Db, donde: Almacen = almacen): Promise<void> {
  if ((await db.q("select 1 from cuenta limit 1")).length) return;
  const id: Record<string, string> = {};
  for (const p of PERSONAS) {
    const [c] = await db.q<{ id: string }>("insert into cuenta (correo_norm) values ($1) returning id", [correoDemo(p.nick)]);
    id[p.nick] = c!.id;
    await crearPerfil(db, c!.id, { nickname: p.nick, bio: p.bio, mayor: true, normas: true });
    await responder(db, c!.id, [...p.intereses]);
  }
  await db.q("insert into rol (cuenta_id, rol) values ($1, 'moderador')", [id.mod_demo]);

  const ids: string[] = [];
  for (const { de, foto, horas, ...b } of PUBLICACIONES) {
    const fotos = foto ? [await procesarFoto(await readFile(path.resolve("db/demo/fotos", `${foto}.jpg`)), donde)] : [];
    const base: Borrador = { tipo: "foto", titulo: "", texto: "", visibilidad: "comunidad", etiquetas: [], pasos: "", ingredientes: "", pesoG: null, fuego: null, minutos: null, reposo: null };
    const p = await publicar(db, id[de]!, { ...base, ...b }, fotos, randomUUID());
    await db.q("update publicacion set publicada_en = now() - make_interval(hours => $2::int) where id = $1", [p.id, horas]);
    ids.push(p.id);
  }
  const [lomo, domingo, sal] = ids as [string, string, string];
  const di = async (de: string, en: string, texto: string, a: string | null = null) => {
    await comentar(db, id[de]!, en, texto, a, randomUUID());
    return (await db.q<{ id: string }>("select id from comentario where publicacion_id = $1 order by creado_en desc limit 1", [en]))[0]!.id;
  };
  const carbon = await di("coni_brasas", lomo, "¿Con qué carbón lo hiciste?");
  await di("marcela_brasas", lomo, "Espino. Dura harto y no hace tanta llama.", carbon);
  await di("nico_parrilla", lomo, "Lo hice el sábado y le di cinco minutos más. Quedó muy bueno.");
  const rato = await di("nico_parrilla", domingo, "¿Cuánto rato las dejas antes de poner la carne?");
  await di("gonza_sur", domingo, "Hasta que se ponen blancas. Unos 40 minutos.", rato);
  await di("gonza_sur", sal, "Después, siempre.");
  await db.q(`update comentario c set creado_en = p.publicada_en + make_interval(mins => 40 * x.n::int)
    from publicacion p, (select id, row_number() over (partition by publicacion_id order by creado_en) n from comentario) x where p.id = c.publicacion_id and x.id = c.id`);
  await probar(db, id.nico_parrilla!, lomo, "ajustes", "Cinco minutos más por lado.");
  await probar(db, id.coni_brasas!, lomo, "resulto", "");
  for (const n of ["gonza_sur", "nico_parrilla", "coni_brasas"]) await darBrasa(db, id[n]!, lomo, true);
  for (const n of ["marcela_brasas", "nico_parrilla"]) await darBrasa(db, id[n]!, domingo, true);
}
