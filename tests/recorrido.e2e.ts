/** Recorre en un navegador lo que hacen Ana, Beto, Caro y moderación. Usa una base temporal y no toca la tuya. */
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { chromium, type Page } from "playwright-core";

const PUERTO = 5199;
const URL_BASE = `http://localhost:${PUERTO}`;
const datos = mkdtempSync(path.join(tmpdir(), "fogaro-"));
const capturas = process.env.CAPTURAS;
const chrome = process.env.CHROME ?? "/usr/bin/google-chrome";
const servidor = spawn(process.execPath, ["node_modules/@react-router/dev/bin.cjs", "dev", "--port", String(PUERTO), "--strictPort"], {
  env: { ...process.env, FOGARO_DATOS: datos, DATABASE_URL: "" }, stdio: ["ignore", "ignore", "inherit"], detached: true,
});

async function esperarServidor(): Promise<void> {
  for (let i = 0; i < 60; i++) {
    if (await fetch(URL_BASE).then((r) => r.ok, () => false)) return;
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error("El servidor no respondió.");
}

const navegador = await chromium.launch(existsSync(chrome) ? { executablePath: chrome, args: ["--no-sandbox"] } : { channel: "chrome" });
const problemas: string[] = [];
let estrictos = true;

async function abrir(): Promise<Page> {
  const contexto = await navegador.newContext({ viewport: { width: 390, height: 844 }, locale: "es-CL" });
  const p = await contexto.newPage();
  p.setDefaultTimeout(8000);
  p.on("pageerror", (e) => problemas.push(`${p.url()}: ${e.message}`));
  p.on("console", (m) => { if (m.type() === "error" && estrictos) problemas.push(`${p.url()}: ${m.text()}`); });
  return p;
}
const ir = async (p: Page, ruta: string) => { await p.goto(URL_BASE + ruta); await p.waitForLoadState("networkidle"); };
async function entrar(nombre: string): Promise<Page> {
  const p = await abrir();
  await ir(p, "/entrar");
  await p.getByRole("button", { name: `@${nombre}` }).click();
  await p.waitForURL(`${URL_BASE}/inicio`);
  await p.getByRole("heading", { name: "Para ti" }).waitFor({ state: "attached" });
  await p.waitForLoadState("networkidle");
  return p;
}
async function foto(p: Page, nombre: string): Promise<void> {
  const sobra = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  assert.equal(sobra, 0, `${nombre} se desborda hacia el lado`);
  if (capturas) await p.screenshot({ path: path.join(capturas, `${nombre}.png`) });
}
async function paso(nombre: string, fn: () => Promise<void>): Promise<void> {
  try {
    await fn();
  } catch (e) {
    console.error(`✗ ${nombre}`, problemas);
    for (const [i, c] of navegador.contexts().entries()) for (const p of capturas ? c.pages() : []) await p.screenshot({ path: path.join(capturas!, `falla-${i}.png`) });
    throw e;
  }
  console.log(`✓ ${nombre}`);
}
const estadoDe = async (p: Page, ruta: string) => (await p.request.get(URL_BASE + ruta)).status();
const enviar = (p: Page) => p.getByRole("button", { name: "Enviar" }).click();

try {
  await esperarServidor();
  let receta = "";
  let urlFoto = "";
  const archivo = (n: string) => path.resolve("db/demo/fotos", `${n}.jpg`);

  await paso("Una persona nueva crea su cuenta y elige intereses", async () => {
    const p = await abrir();
    await ir(p, "/publicar");
    assert.match(p.url(), /entrar\?volver=%2Fpublicar/);
    await p.getByLabel("Correo").fill("dani@ejemplo.invalid");
    await p.getByRole("button", { name: "Pedir mi código" }).click();
    const codigo = await p.locator("p.demo strong").innerText();
    await p.getByLabel("Código").fill(codigo);
    await p.getByRole("button", { name: "Entrar", exact: true }).click();
    await p.waitForURL("**/crear-perfil");
    await p.getByLabel("Nickname").fill("Ana_Demo");
    await p.getByLabel(/18 años/).check();
    await p.getByLabel(/Acepto las normas/).check();
    estrictos = false; // el 409 esperado aparece en la consola
    await p.getByRole("button", { name: "Seguir" }).click();
    await p.getByText("ya está ocupado").waitFor();
    estrictos = true;
    await p.getByLabel("Nickname").fill("dani_prueba");
    await p.getByRole("button", { name: "Seguir" }).click();
    await p.waitForURL("**/intereses**");
    await p.waitForLoadState("networkidle");
    await p.getByLabel("Gas").check();
    await foto(p, "intereses");
    await p.getByRole("button", { name: "Seguir" }).click();
    await p.getByLabel("Pescados").check();
    await p.getByRole("button", { name: "Seguir" }).click();
    await p.getByRole("button", { name: "Seguir" }).click();
    await p.getByLabel("Soy anfitrión").check();
    await p.getByRole("button", { name: "Ver mi inicio" }).click();
    await p.waitForURL("**/inicio");
    assert.match(await p.locator("article").first().innerText(), /Reineta/);
    await p.context().close();
  });

  const ana = await entrar("ana_demo");
  await foto(ana, "inicio");
  const beto = await entrar("beto_demo");
  const caro = await entrar("caro_demo");

  await paso("Ana y Beto ven inicios distintos", async () => {
    assert.notEqual(await ana.locator("article h2").first().innerText(), await beto.locator("article h2").first().innerText());
  });
  await paso("Ana publica solo una foto, sin datos de receta", async () => {
    await ir(ana, "/publicar");
    assert.equal(await ana.getByLabel("Nombre de la receta").count(), 0);
    estrictos = false;
    await ana.getByRole("button", { name: "Publicar foto" }).click();
    await ana.getByText("Agrega al menos una foto").waitFor();
    estrictos = true;
    await ana.locator("input[type=file]").setInputFiles(archivo("sal"));
    await ana.locator("input[type=file]").setInputFiles(archivo("brasas")); // se suma, no reemplaza
    assert.equal(await ana.locator(".miniatura").count(), 2);
    assert.equal(await ana.getByText("Agrega al menos una foto").count(), 0);
    await ana.getByLabel(/Cuenta algo/).fill("Probando la sal de mar");
    await foto(ana, "publicar");
    await ana.getByRole("button", { name: "Publicar foto" }).click();
    await ana.waitForURL("**/p/*");
    await ana.getByText("Probando la sal de mar").waitFor();
    assert.equal(await ana.locator(".galeria li").count(), 2);
    assert.equal(await ana.getByText("¿Lo probaste?").count() + (await ana.getByText("Paso a paso").count()), 0);
  });
  await paso("Ana publica una receta, y un error no borra lo escrito", async () => {
    await ir(ana, "/publicar?tipo=receta");
    await ana.locator("input[type=file]").setInputFiles(archivo("tabla"));
    await ana.getByLabel("Nombre de la receta").fill("Entraña con chimichurri");
    await ana.getByLabel(/Paso a paso/).fill("Prende el carbón.\nSella por lado y lado.");
    await ana.getByLabel("Peso").fill("mucho");
    await ana.getByLabel("Tiempo").fill("18");
    await ana.getByLabel("Fuego").selectOption("carbon");
    estrictos = false;
    await ana.getByRole("button", { name: "Publicar receta" }).click();
    await ana.getByText("Escribe solo el número").waitFor();
    estrictos = true;
    assert.equal(await ana.getByLabel("Nombre de la receta").inputValue(), "Entraña con chimichurri");
    assert.equal(await ana.locator(".miniatura").count(), 1);
    await ana.getByLabel("Peso").fill("0,8");
    await ana.getByRole("button", { name: "Publicar receta" }).click();
    await ana.waitForURL("**/p/*");
    receta = new URL(ana.url()).pathname;
    assert.match(await ana.locator(".banda").innerText(), /800 g[\s\S]*Carbón[\s\S]*18 min/);
    urlFoto = (await ana.locator(".galeria img").first().getAttribute("src"))!;
  });
  await paso("Beto la encuentra sin tildes, comenta, da una brasa, guarda y cuenta que la probó", async () => {
    await ir(beto, "/buscar");
    await beto.getByLabel("¿Qué vas a hacer hoy?").fill("ENTRANA carbon");
    await beto.keyboard.press("Enter");
    await beto.getByRole("link", { name: /Entraña/ }).click();
    await beto.waitForURL(`**${receta}`);
    await beto.getByLabel("Tu comentario").fill("¿Cuánto sellaste por lado?");
    await enviar(beto);
    await beto.getByRole("heading", { name: "1 comentario" }).waitFor();
    assert.equal(await beto.getByLabel("Tu comentario").inputValue(), "");
    await beto.getByRole("button", { name: /Dar una brasa/ }).click();
    await beto.getByRole("button", { name: "Guardar", exact: true }).click();
    await beto.getByLabel("Con ajustes").check();
    await beto.getByPlaceholder(/Qué cambiaste/).fill("Un minuto menos");
    await beto.getByRole("button", { name: "Contar cómo me fue" }).click();
    await beto.getByText("1 persona ya contó cómo le fue").waitFor();
    await beto.waitForLoadState("networkidle");
    await beto.reload();
    assert.equal(await beto.getByRole("button", { name: /1 brasa/ }).getAttribute("aria-pressed"), "true");
    assert.equal(await beto.getByRole("button", { name: "Guardar", exact: true }).getAttribute("aria-pressed"), "true");
  });
  await paso("Ana recibe los avisos y responde", async () => {
    await ir(ana, "/actividad");
    const texto = await ana.locator("main").innerText();
    for (const t of ["comentó en", "le dio una brasa", "Con ajustes"]) assert.ok(texto.includes(t), t);
    assert.ok(!/guard/i.test(texto));
    await foto(ana, "actividad");
    await ir(ana, receta);
    await ana.getByRole("button", { name: "Responder" }).click();
    await ana.getByText("Respondes a @beto_demo").waitFor();
    await ana.getByLabel("Tu comentario").fill("Tres minutos.");
    await enviar(ana);
    await ana.locator(".comentario.respuesta").waitFor();
    await foto(ana, "publicacion");
  });
  await paso("Los guardados de Beto no los ve nadie más", async () => {
    await ir(beto, "/perfil?ver=guardados");
    assert.equal(await beto.locator(".cuadros a").count(), 1);
    await ir(caro, "/perfil?ver=guardados");
    assert.equal(await caro.locator(".cuadros a").count(), 0);
  });
  await paso("«No me interesa» se puede deshacer", async () => {
    await ir(caro, "/inicio");
    const n = await caro.locator("article").count();
    await caro.getByRole("button", { name: "No me interesa" }).first().click();
    await caro.getByText("Te mostraremos menos de esto").waitFor();
    await caro.waitForLoadState("networkidle");
    await caro.getByRole("button", { name: "Deshacer" }).click();
    await caro.getByText("Te mostraremos menos de esto").waitFor({ state: "detached" });
    assert.equal(await caro.locator("article").count(), n);
  });
  await paso("Caro reporta, moderación oculta con motivo y luego restituye", async () => {
    await ir(caro, receta);
    await caro.getByLabel("Más opciones").click();
    await caro.getByRole("link", { name: "Reportar publicación" }).click();
    await caro.getByLabel("Consejo que puede causar daño").check();
    await caro.getByRole("button", { name: "Enviar reporte" }).click();
    await caro.getByText("Gracias por avisar").waitFor();
    assert.equal(await estadoDe(caro, "/moderacion"), 404);
    const mod = await entrar("mod_demo");
    await ir(mod, "/moderacion");
    await foto(mod, "moderacion");
    await mod.getByLabel(/Motivo/).fill("Revisamos la seguridad");
    await mod.getByRole("button", { name: "Ocultar" }).click();
    await mod.getByText("No hay reportes por revisar").waitFor();
    assert.equal(await estadoDe(caro, receta), 404);
    assert.equal(await estadoDe(caro, urlFoto), 404);
    await ir(ana, receta);
    await ana.getByText("Moderación ocultó esta publicación").waitFor();
    await ir(mod, "/moderacion?ver=ocultos");
    await mod.getByLabel(/Motivo/).fill("Quedó corregida");
    await mod.getByRole("button", { name: "Volver a mostrar" }).click();
    await mod.getByText("No hay nada oculto").waitFor();
    assert.equal(await estadoDe(caro, receta), 200);
  });
  await paso("Sin cuenta solo se ve lo público", async () => {
    const p = await abrir();
    assert.equal(await estadoDe(p, receta), 404);
    assert.equal(await estadoDe(p, urlFoto), 404);
    await ir(p, "/");
    await foto(p, "portada");
    await p.getByRole("link", { name: /Lomo vetado/ }).click();
    await p.getByText("entra a Fogaro").waitFor();
    const ajeno = await p.request.post(`${URL_BASE}/salir`, { headers: { Origin: "https://otro.example" }, form: {} });
    assert.ok([400, 403].includes(ajeno.status()), `origen ajeno: ${ajeno.status()}`);
  });
  await paso("Ana edita y luego elimina: la receta y su foto dejan de abrir", async () => {
    await ir(ana, `${receta}/editar`);
    assert.equal(await ana.getByLabel("Peso").inputValue(), "0,8");
    await ana.getByLabel("Nombre de la receta").fill("Entraña corregida");
    await ana.getByRole("button", { name: "Guardar cambios" }).click();
    await ana.getByRole("heading", { name: "Entraña corregida" }).waitFor();
    assert.equal(await estadoDe(beto, `${receta}/editar`), 404);
    await ana.getByLabel("Más opciones").click();
    await ana.getByText("Eliminar", { exact: true }).first().click();
    await ana.getByRole("button", { name: "Sí, eliminar" }).click();
    await ana.waitForURL("**/perfil");
    assert.equal(await estadoDe(beto, receta), 404);
    assert.equal(await estadoDe(beto, urlFoto), 404);
  });
  await paso("Beto bloquea a Ana y dejan de verse", async () => {
    await ir(beto, "/u/ana_demo");
    await beto.getByText("Bloquear", { exact: true }).click();
    await beto.getByRole("button", { name: "Sí, bloquear" }).click();
    await beto.waitForURL("**/inicio?nuevo=1");
    assert.equal(await estadoDe(ana, "/u/beto_demo"), 404);
    await ir(beto, "/cuenta");
    await beto.getByRole("button", { name: "Desbloquear" }).click();
    await beto.getByText("No has bloqueado a nadie").waitFor();
  });
  await paso("Al salir se cierra la sesión", async () => {
    await beto.getByRole("button", { name: "Salir", exact: true }).click();
    await beto.waitForURL(`${URL_BASE}/`);
    await ir(beto, "/inicio");
    assert.match(beto.url(), /entrar/);
  });
  assert.deepEqual(problemas, [], "hubo errores en el navegador");
  console.log("\nRecorrido completo.");
} finally {
  await navegador.close();
  if (servidor.pid) try { process.kill(-servidor.pid); } catch { servidor.kill(); }
  rmSync(datos, { recursive: true, force: true });
}
