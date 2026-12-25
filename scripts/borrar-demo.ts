import { rm } from "node:fs/promises";
import path from "node:path";

// Borra solo la base y las fotos de la demostración local.
await rm(path.resolve(process.env.FOGARO_DATOS ?? ".data"), { recursive: true, force: true });
console.log("Demostración borrada. Se vuelve a crear con `npm run dev`.");
