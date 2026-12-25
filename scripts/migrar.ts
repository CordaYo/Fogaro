import { abrirPostgres } from "../app/lib/db.server.ts";
import { migrar } from "../app/lib/migrar.server.ts";

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("Falta DATABASE_URL. La base local se migra sola al correr `npm run dev`.");
  process.exit(1);
}
const db = await abrirPostgres(url);
try {
  const nuevas = await migrar(db);
  console.log(nuevas.length ? `Migraciones aplicadas: ${nuevas.join(", ")}` : "La base ya está al día.");
} finally {
  await db.cerrar();
}
